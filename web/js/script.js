// --- Basic SVG + zoom setup -------------------------------------------------

const width = 1200;
const height = 700;

const svg = d3
  .select("#graph")
  .attr("viewBox", [0, 0, width, height])
  .attr("preserveAspectRatio", "xMidYMid meet");

// background star layer (doesn't zoom)
const starLayer = svg.append("g").attr("class", "stars");

// main graph layer (gets zoomed and panned)
const graphLayer = svg.append("g").attr("class", "graph-layer");

// zoom & pan
const zoom = d3
  .zoom()
  .scaleExtent([0.5, 2.5])
  .on("zoom", (event) => {
    graphLayer.attr("transform", event.transform);
  });

svg.call(zoom);

// star field
for (let i = 0; i < 140; i++) {
  starLayer
    .append("circle")
    .attr("cx", Math.random() * width)
    .attr("cy", Math.random() * height)
    .attr("r", Math.random() * 1.4 + 0.4)
    .attr("fill", "#64748b")
    .attr("opacity", Math.random() * 0.7 + 0.2);
}

// hub glow filter
const defs = svg.append("defs");
const hubGlow = defs
  .append("filter")
  .attr("id", "hubGlow")
  .attr("x", "-50%")
  .attr("y", "-50%")
  .attr("width", "200%")
  .attr("height", "200%");

hubGlow
  .append("feGaussianBlur")
  .attr("stdDeviation", 3)
  .attr("result", "coloredBlur");

const feMerge = hubGlow.append("feMerge");
feMerge.append("feMergeNode").attr("in", "coloredBlur");
feMerge.append("feMergeNode").attr("in", "SourceGraphic");

// --- DOM refs ---------------------------------------------------------------

const tooltip = d3
  .select("body")
  .append("div")
  .attr("class", "tooltip")
  .style("opacity", 0);

const summaryList = document.getElementById("summaryList");
const hubList = document.getElementById("hubList");
const chargeSlider = document.getElementById("chargeStrength");
const chargeValue = document.getElementById("chargeValue");
const labelModeSelect = document.getElementById("labelMode");
const startNodeSelect = document.getElementById("startNode");

const fromSelect = document.getElementById("fromSelect");
const toSelect = document.getElementById("toSelect");
const btnShowDistance = document.getElementById("btnShowDistance");
const btnShortestPath = document.getElementById("btnShortestPath");
const distanceResult = document.getElementById("distanceResult");
const shortestPathResult = document.getElementById("shortestPathResult");

const btnBFS = document.getElementById("btnBFS");
const btnDFS = document.getElementById("btnDFS");
const chkAnimate = document.getElementById("chkAnimate");
const traversalResult = document.getElementById("traversalResult");

const btnCluster = document.getElementById("btnCluster");
const clusterInfo = document.getElementById("clusterInfo");

const btnCentrality = document.getElementById("btnCentrality");
const centralityTableBody = document.querySelector("#centralityTable tbody");

const themeSelect = document.getElementById("themeSelect");
const btnExportSvg = document.getElementById("btnExportSvg");

// selection state for distance
let selectedAirportA = null;
let selectedAirportB = null;

// --- Haversine distance (miles) --------------------------------------------

function haversineMiles(lat1, lon1, lat2, lon2) {
  const R = 3958.8;
  const toRad = (d) => (d * Math.PI) / 180;
  lat1 = toRad(lat1);
  lon1 = toRad(lon1);
  lat2 = toRad(lat2);
  lon2 = toRad(lon2);
  const dlat = lat2 - lat1;
  const dlon = lon2 - lon1;
  const a =
    Math.sin(dlat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dlon / 2) ** 2;
  const c = 2 * Math.asin(Math.sqrt(a));
  return R * c;
}

// --- Load data --------------------------------------------------------------

Promise.all([
  d3.csv("datasets/world_airline_routes.csv"),
  d3.csv("datasets/world_airport_coords.csv"),
]).then(([routes, coords]) => {
  // build nodes + links
  const nodeMap = new Map();
  const links = [];

  routes.forEach((r) => {
    const s = r.source.trim();
    const t = r.target.trim();
    if (!nodeMap.has(s)) nodeMap.set(s, { id: s });
    if (!nodeMap.has(t)) nodeMap.set(t, { id: t });
    links.push({ source: s, target: t });
  });

  const nodes = Array.from(nodeMap.values());

  // coordinates / metadata
  const coordMap = new Map();
  coords.forEach((r) => {
    const id = r.airport.trim();
    coordMap.set(id, {
      lat: +r.lat,
      lon: +r.lon,
      city: r.city || "",
      country: r.country || "",
    });
  });

  // degrees
  const degree = new Map(nodes.map((n) => [n.id, 0]));
  links.forEach((l) => {
    degree.set(l.source, (degree.get(l.source) || 0) + 1);
    degree.set(l.target, (degree.get(l.target) || 0) + 1);
  });
  nodes.forEach((n) => {
    n.degree = degree.get(n.id) || 0;
  });

  const hubs = [...nodes].sort((a, b) => b.degree - a.degree).slice(0, 10);

  // summary
  summaryList.innerHTML = "";
  const items = [
    `Total airports (nodes): <strong>${nodes.length}</strong>`,
    `Total routes (edges): <strong>${links.length}</strong>`,
    `Top hub: <strong>${hubs[0].id}</strong> (${hubs[0].degree} routes)`,
  ];
  items.forEach((html) => {
    const li = document.createElement("li");
    li.innerHTML = html;
    summaryList.appendChild(li);
  });

  // hubs list
  hubList.innerHTML = "";
  hubs.forEach((h) => {
    const li = document.createElement("li");
    li.textContent = `${h.id} — degree ${h.degree}`;
    hubList.appendChild(li);
  });

  // dropdowns
  const airportIds = [...nodes].map((n) => n.id).sort();
  airportIds.forEach((id) => {
    const o1 = document.createElement("option");
    o1.value = id;
    o1.textContent = id;
    fromSelect.appendChild(o1);

    const o2 = document.createElement("option");
    o2.value = id;
    o2.textContent = id;
    toSelect.appendChild(o2);

    const o3 = document.createElement("option");
    o3.value = id;
    o3.textContent = id;
    startNodeSelect.appendChild(o3);
  });

  const degreeExtent = d3.extent(nodes, (d) => d.degree);
  const sizeScale = d3.scaleLinear().domain(degreeExtent).range([7, 18]);

  const baseColorScale = d3
    .scaleLinear()
    .domain(degreeExtent)
    .range(["#38bdf8", "#fb923c"]);

  // adjacency
  const neighbors = new Map(nodes.map((n) => [n.id, new Set()]));
  links.forEach((l) => {
    neighbors.get(l.source).add(l.target);
    neighbors.get(l.target).add(l.source);
  });

  // --- Graph rendering ------------------------------------------------------

  const link = graphLayer
    .append("g")
    .attr("stroke-width", 1.1)
    .selectAll("line")
    .data(links)
    .join("line")
    .attr("class", "link")
    .attr("stroke", "#64748b")
    .attr("stroke-opacity", 0.6);

  const node = graphLayer
    .append("g")
    .selectAll("g")
    .data(nodes)
    .join("g")
    .attr("class", "node");

  const nodeCircle = node
    .append("circle")
    .attr("r", (d) => sizeScale(d.degree))
    .attr("fill", (d) => baseColorScale(d.degree))
    .attr("stroke", "#020617")
    .attr("stroke-width", 1.5);

  const hubIdsSet = new Set(hubs.map((h) => h.id));
  nodeCircle.filter((d) => hubIdsSet.has(d.id)).attr("filter", "url(#hubGlow)");

  const labels = node
    .append("text")
    .attr("text-anchor", "middle")
    .attr("dy", (d) => -sizeScale(d.degree) - 2)
    .attr("fill", "#e5e7eb")
    .attr("font-size", 9)
    .text((d) => d.id);

  // label modes
  function applyLabelMode(mode) {
    if (mode === "none") {
      labels.style("display", "none");
    } else if (mode === "all") {
      labels.style("display", "block");
    } else {
      const hubsSet = new Set(hubs.map((h) => h.id));
      labels.style("display", (d) => (hubsSet.has(d.id) ? "block" : "none"));
    }
  }
  applyLabelMode(labelModeSelect.value);
  labelModeSelect.addEventListener("change", () => {
    applyLabelMode(labelModeSelect.value);
  });

  // --- distance selection ---------------------------------------------------

  function highlightSelection() {
    nodeCircle
      .attr("stroke", (d) =>
        d.id === selectedAirportA || d.id === selectedAirportB
          ? "#facc15"
          : "#020617"
      )
      .attr("stroke-width", (d) =>
        d.id === selectedAirportA || d.id === selectedAirportB ? 2.4 : 1.5
      )
      .classed(
        "selectedAB",
        (d) => d.id === selectedAirportA || d.id === selectedAirportB
      );
  }

  function updateDistanceDisplay() {
    if (!selectedAirportA || !selectedAirportB) {
      distanceResult.textContent =
        "Select or click two airports to see distance in miles.";
      return;
    }
    if (!coordMap.has(selectedAirportA) || !coordMap.has(selectedAirportB)) {
      distanceResult.textContent = `No coordinates for ${selectedAirportA} or ${selectedAirportB}.`;
      return;
    }
    const a = coordMap.get(selectedAirportA);
    const b = coordMap.get(selectedAirportB);
    const d = haversineMiles(a.lat, a.lon, b.lat, b.lon);
    distanceResult.innerHTML =
      `Distance between <strong>${selectedAirportA}</strong> and ` +
      `<strong>${selectedAirportB}</strong> is ` +
      `<strong>${d.toFixed(1)} miles</strong> (great-circle).`;
  }

  function syncDropdowns() {
    fromSelect.value = selectedAirportA || "";
    toSelect.value = selectedAirportB || "";
  }

  node.on("click", (event, d) => {
    const id = d.id;
    if (!selectedAirportA || (selectedAirportA && selectedAirportB)) {
      selectedAirportA = id;
      selectedAirportB = null;
    } else if (!selectedAirportB && id !== selectedAirportA) {
      selectedAirportB = id;
    } else if (id === selectedAirportA) {
      selectedAirportA = null;
    }
    syncDropdowns();
    highlightSelection();
    updateDistanceDisplay();
  });

  fromSelect.addEventListener("change", () => {
    selectedAirportA = fromSelect.value || null;
    highlightSelection();
    updateDistanceDisplay();
  });

  toSelect.addEventListener("change", () => {
    selectedAirportB = toSelect.value || null;
    highlightSelection();
    updateDistanceDisplay();
  });

  btnShowDistance.addEventListener("click", () => {
    selectedAirportA = fromSelect.value || null;
    selectedAirportB = toSelect.value || null;
    highlightSelection();
    updateDistanceDisplay();
  });

  // --- force simulation & spacing ------------------------------------------

  let chargeStrength = +chargeSlider.value;

  const simulation = d3
    .forceSimulation(nodes)
    .force(
      "link",
      d3
        .forceLink(links)
        .id((d) => d.id)
        .distance(() => 95 + 10 * Math.random())
    )
    .force("charge", d3.forceManyBody().strength(chargeStrength))
    .force("center", d3.forceCenter(width / 2.3, height / 2))
    .force(
      "collide",
      d3.forceCollide().radius((d) => sizeScale(d.degree) + 10).iterations(3)
    )
    .on("tick", ticked);

  function ticked() {
    link
      .attr("x1", (d) => d.source.x)
      .attr("y1", (d) => d.source.y)
      .attr("x2", (d) => d.target.x)
      .attr("y2", (d) => d.target.y);

    node.attr("transform", (d) => `translate(${d.x},${d.y})`);
  }

  node.call(
    d3
      .drag()
      .on("start", (event, d) => {
        if (!event.active) simulation.alphaTarget(0.2).restart();
        d.fx = d.x;
        d.fy = d.y;
      })
      .on("drag", (event, d) => {
        d.fx = event.x;
        d.fy = event.y;
      })
      .on("end", (event, d) => {
        if (!event.active) simulation.alphaTarget(0);
        d.fx = null;
        d.fy = null;
      })
  );

  chargeSlider.addEventListener("input", () => {
    chargeStrength = +chargeSlider.value;
    chargeValue.textContent = chargeStrength;
    simulation.force("charge", d3.forceManyBody().strength(chargeStrength));
    simulation.alpha(0.7).restart();
  });

  // --- tooltip + hover neighbourhood ---------------------------------------

  node
    .on("mouseenter", (event, d) => {
      const id = d.id;
      const nbrs = neighbors.get(id) || new Set();

      nodeCircle
        .classed("hovered", (n) => n.id === id || nbrs.has(n.id))
        .attr("opacity", (n) =>
          n.id === id || nbrs.has(n.id) ? 1 : 0.2
        );

      link.attr("stroke-opacity", (l) => {
        const a = l.source.id;
        const b = l.target.id;
        const hit =
          a === id || b === id || nbrs.has(a) || nbrs.has(b);
        return hit ? 0.95 : 0.1;
      });

      const info = coordMap.get(id);
      const deg = degree.get(id) ?? 0;
      const lines = [
        `<strong>${id}</strong>`,
        info?.city || info?.country
          ? `${info.city || ""} ${info.country || ""}`.trim()
          : "",
        `Degree: ${deg}`,
        info ? `(${info.lat.toFixed(2)}, ${info.lon.toFixed(2)})` : "",
      ].filter(Boolean);

      tooltip
        .style("opacity", 1)
        .html(lines.join("<br/>"))
        .style("left", event.clientX + 12 + "px")
        .style("top", event.clientY + 12 + "px");
    })
    .on("mousemove", (event) => {
      tooltip
        .style("left", event.clientX + 12 + "px")
        .style("top", event.clientY + 12 + "px");
    })
    .on("mouseleave", () => {
      nodeCircle.classed("hovered", false).attr("opacity", 1);
      link.attr("stroke-opacity", 0.6);
      tooltip.style("opacity", 0);
    });

  // --- BFS / DFS ------------------------------------------------------------

  function bfs(startId) {
    const visited = new Set();
    const q = [];
    const treeEdges = [];
    visited.add(startId);
    q.push(startId);
    const order = [];
    while (q.length) {
      const u = q.shift();
      order.push(u);
      const nbrs = [...neighbors.get(u)].sort();
      for (const v of nbrs) {
        if (!visited.has(v)) {
          visited.add(v);
          q.push(v);
          treeEdges.push({ u, v });
        }
      }
    }
    return { order, treeEdges };
  }

  function dfs(startId) {
    const visited = new Set();
    const treeEdges = [];
    const order = [];
    function _dfs(u) {
      visited.add(u);
      order.append;
      order.push(u);
      const nbrs = [...neighbors.get(u)].sort();
      for (const v of nbrs) {
        if (!visited.has(v)) {
          treeEdges.push({ u, v });
          _dfs(v);
        }
      }
    }
    _dfs(startId);
    return { order, treeEdges };
  }

  function key(a, b) {
    return a < b ? `${a}||${b}` : `${b}||${a}`;
  }

  function resetEdgesAndNodes() {
    link
      .attr("stroke", "#64748b")
      .attr("stroke-width", 1.1)
      .attr("stroke-dasharray", null)
      .classed("path-highlight", false)
      .attr("stroke-opacity", 0.6);

    nodeCircle
      .attr("fill", (d) => baseColorScale(d.degree))
      .attr("opacity", 1);
  }

  function highlightTraversal(treeEdges, method, order) {
    resetEdgesAndNodes();

    const treeSet = new Set(treeEdges.map((e) => key(e.u, e.v)));

    link
      .filter((d) => treeSet.has(key(d.source.id, d.target.id)))
      .attr("stroke", method === "BFS" ? "#22c55e" : "#f97316")
      .attr("stroke-width", 2.4)
      .attr("stroke-dasharray", method === "DFS" ? "4,3" : null)
      .attr("stroke-opacity", 0.95);

    nodeCircle.attr("fill", (d) => {
      const idx = order.indexOf(d.id);
      if (idx === -1) return baseColorScale(d.degree);
      const t = idx / Math.max(1, order.length - 1);
      return method === "BFS"
        ? d3.interpolateBlues(0.3 + 0.6 * t)
        : d3.interpolateOranges(0.3 + 0.6 * t);
    });

    traversalResult.innerHTML =
      `<strong>${method} order (${order.length}):</strong> ` +
      order.join(" → ");
  }

  function animateTraversal(treeEdges, method, order) {
    resetEdgesAndNodes();

    const treeSet = new Set(treeEdges.map((e) => key(e.u, e.v)));
    const visited = new Set();
    const stepMs = 240;

    order.forEach((nid, index) => {
      setTimeout(() => {
        visited.add(nid);

        nodeCircle.attr("fill", (d) => {
          if (!visited.has(d.id)) return "#0f172a";
          const idx = order.indexOf(d.id);
          const t = idx / Math.max(1, order.length - 1);
          return method === "BFS"
            ? d3.interpolateBlues(0.35 + 0.6 * t)
            : d3.interpolateOranges(0.35 + 0.6 * t);
        });

        link
          .filter((d) => treeSet.has(key(d.source.id, d.target.id)))
          .attr("stroke", (d) =>
            visited.has(d.source.id) && visited.has(d.target.id)
              ? method === "BFS"
                ? "#22c55e"
                : "#f97316"
              : "#475569"
          )
          .attr("stroke-width", (d) =>
            visited.has(d.source.id) && visited.has(d.target.id) ? 2.6 : 1.3
          )
          .attr("stroke-dasharray", method === "DFS" ? "4,3" : null)
          .attr("stroke-opacity", (d) =>
            visited.has(d.source.id) && visited.has(d.target.id) ? 0.95 : 0.5
          );

        if (index === order.length - 1) {
          traversalResult.innerHTML =
            `<strong>${method} order (${order.length}):</strong> ` +
            order.join(" → ");
        }
      }, stepMs * index);
    });
  }

  btnBFS.addEventListener("click", () => {
    let start = startNodeSelect.value;
    if (!start) start = hubs[0].id;
    const { order, treeEdges } = bfs(start);
    if (chkAnimate.checked) {
      animateTraversal(treeEdges, "BFS", order);
    } else {
      highlightTraversal(treeEdges, "BFS", order);
    }
  });

  btnDFS.addEventListener("click", () => {
    let start = startNodeSelect.value;
    if (!start) start = hubs[0].id;
    const { order, treeEdges } = dfs(start);
    if (chkAnimate.checked) {
      animateTraversal(treeEdges, "DFS", order);
    } else {
      highlightTraversal(treeEdges, "DFS", order);
    }
  });

  // --- shortest path (unweighted BFS) + animation --------------------------

  function shortestPath(start, target) {
    if (!start || !target) return null;
    if (start === target) return [start];

    const prev = new Map();
    const visited = new Set([start]);
    const q = [start];
    let qi = 0;

    while (qi < q.length) {
      const u = q[qi++];
      const nbrs = neighbors.get(u) || new Set();
      for (const v of nbrs) {
        if (!visited.has(v)) {
          visited.add(v);
          prev.set(v, u);
          if (v === target) {
            const path = [v];
            let cur = v;
            while (prev.has(cur)) {
              cur = prev.get(cur);
              path.push(cur);
            }
            return path.reverse();
          }
          q.push(v);
        }
      }
    }
    return null;
  }

  function animateShortestPath(path) {
    const pathSet = new Set(path);
    const pathEdges = new Set();
    for (let i = 0; i < path.length - 1; i++) {
      pathEdges.add(key(path[i], path[i + 1]));
    }

    const orderedNodes = path.map((id) => id);
    const stepMs = 260;

    resetEdgesAndNodes();
    highlightSelection();

    orderedNodes.forEach((id, idx) => {
      setTimeout(() => {
        const visited = new Set(orderedNodes.slice(0, idx + 1));

        nodeCircle
          .attr("fill", (d) => (visited.has(d.id) ? "#a855f7" : "#1e293b"))
          .attr("opacity", (d) => (pathSet.has(d.id) ? 1 : 0.35));

        link
          .attr("stroke-opacity", (d) =>
            pathEdges.has(key(d.source.id, d.target.id)) ? 0.95 : 0.1
          )
          .attr("stroke-width", (d) =>
            pathEdges.has(key(d.source.id, d.target.id)) ? 2.8 : 1.1
          )
          .attr("stroke", (d) =>
            pathEdges.has(key(d.source.id, d.target.id))
              ? "#a855f7"
              : "#475569"
          );

        if (idx === orderedNodes.length - 1) {
          shortestPathResult.innerHTML =
            `<strong>Shortest path (${path.length - 1} hops):</strong> ` +
            path.join(" → ");
        }
      }, stepMs * idx);
    });
  }

  btnShortestPath.addEventListener("click", () => {
    const start = fromSelect.value || selectedAirportA;
    const target = toSelect.value || selectedAirportB;

    if (!start || !target) {
      shortestPathResult.textContent =
        "Select From and To airports (or click nodes) then press Shortest Path.";
      return;
    }

    const path = shortestPath(start, target);
    if (!path) {
      shortestPathResult.textContent = `No path found between ${start} and ${target} (graph is disconnected).`;
      return;
    }

    animateShortestPath(path);
  });

  // --- clustering (label propagation) --------------------------------------

  function computeCommunities() {
    const labels = new Map(nodes.map((n) => [n.id, n.id]));
    const ids = nodes.map((n) => n.id);
    let changed = true;
    let iter = 0;
    while (changed && iter < 30) {
      changed = false;
      iter += 1;
      for (const v of ids) {
        const neigh = neighbors.get(v);
        if (!neigh || neigh.size === 0) continue;
        const counts = new Map();
        neigh.forEach((u) => {
          const lab = labels.get(u);
          counts.set(lab, (counts.get(lab) || 0) + 1);
        });
        let bestLabel = labels.get(v);
        let bestCount = -1;
        counts.forEach((cnt, lab) => {
          if (cnt > bestCount || (cnt === bestCount && lab < bestLabel)) {
            bestCount = cnt;
            bestLabel = lab;
          }
        });
        if (bestLabel !== labels.get(v)) {
          labels.set(v, bestLabel);
          changed = true;
        }
      }
    }
    const commMap = new Map();
    labels.forEach((lab, v) => {
      if (!commMap.has(lab)) commMap.set(lab, []);
      commMap.get(lab).push(v);
    });
    return commMap;
  }

  btnCluster.addEventListener("click", () => {
    const commMap = computeCommunities();
    const communities = Array.from(commMap.values()).sort(
      (a, b) => b.length - a.length
    );
    const numComms = communities.length;

    const color = d3.scaleOrdinal(d3.schemeTableau10);

    const nodeToCommIndex = new Map();
    communities.forEach((group, i) => {
      group.forEach((id) => nodeToCommIndex.set(id, i));
    });

    nodeCircle
      .transition()
      .duration(600)
      .attr("fill", (d) => {
        const idx = nodeToCommIndex.get(d.id) ?? 0;
        return color(idx);
      });

    clusterInfo.innerHTML =
      `Detected <strong>${numComms}</strong> communities. ` +
      `Largest: <strong>${communities[0].length}</strong> airports, ` +
      `2nd largest: <strong>${
        communities[1] ? communities[1].length : "-"
      }</strong>.`;
  });

  // --- CENTRALITY (degree, betweenness, closeness) -------------------------

  function computeCentrality() {
    const nodeIds = nodes.map((n) => n.id);

    // degree
    const degreeC = new Map();
    nodes.forEach((n) => degreeC.set(n.id, n.degree));

    // closeness
    const closenessC = new Map();
    for (const s of nodeIds) {
      const dist = new Map(nodeIds.map((id) => [id, Infinity]));
      const q = [];
      dist.set(s, 0);
      q.push(s);
      let idx = 0;

      while (idx < q.length) {
        const u = q[idx++];
        const d0 = dist.get(u);
        (neighbors.get(u) || new Set()).forEach((v) => {
          if (dist.get(v) === Infinity) {
            dist.set(v, d0 + 1);
            q.push(v);
          }
        });
      }

      let sum = 0;
      let reachable = 0;
      dist.forEach((dv) => {
        if (dv !== Infinity && dv > 0) {
          sum += dv;
          reachable += 1;
        }
      });
      closenessC.set(s, sum > 0 ? reachable / sum : 0);
    }

    // betweenness (Brandes)
    const betweennessC = new Map(nodeIds.map((id) => [id, 0]));

    for (const s of nodeIds) {
      const stack = [];
      const pred = new Map(nodeIds.map((id) => [id, []]));
      const sigma = new Map(nodeIds.map((id) => [id, 0]));
      const dist = new Map(nodeIds.map((id) => [id, -1]));

      sigma.set(s, 1);
      dist.set(s, 0);

      const queue = [s];
      let qi = 0;
      while (qi < queue.length) {
        const v = queue[qi++];
        stack.push(v);
        (neighbors.get(v) || new Set()).forEach((w) => {
          if (dist.get(w) < 0) {
            dist.set(w, dist.get(v) + 1);
            queue.push(w);
          }
          if (dist.get(w) === dist.get(v) + 1) {
            sigma.set(w, sigma.get(w) + sigma.get(v));
            pred.get(w).push(v);
          }
        });
      }

      const delta = new Map(nodeIds.map((id) => [id, 0]));
      while (stack.length) {
        const w = stack.pop();
        const sigW = sigma.get(w) || 1;
        const coeff = (1 + delta.get(w)) / sigW;
        pred.get(w).forEach((v) => {
          delta.set(v, delta.get(v) + (sigma.get(v) || 0) * coeff);
        });
        if (w !== s) {
          betweennessC.set(w, betweennessC.get(w) + delta.get(w));
        }
      }
    }

    // undirected: divide by 2
    betweennessC.forEach((val, key) => {
      betweennessC.set(key, val / 2);
    });

    return { degreeC, betweennessC, closenessC };
  }

  btnCentrality.addEventListener("click", () => {
    const { degreeC, betweennessC, closenessC } = computeCentrality();

    const rows = nodes.map((n) => ({
      id: n.id,
      degree: degreeC.get(n.id),
      bet: betweennessC.get(n.id),
      close: closenessC.get(n.id),
    }));

    rows.sort((a, b) => b.bet - a.bet);

    centralityTableBody.innerHTML = "";
    rows.forEach((r) => {
      const tr = document.createElement("tr");
      const tdId = document.createElement("td");
      const tdDeg = document.createElement("td");
      const tdBet = document.createElement("td");
      const tdClose = document.createElement("td");
      tdId.textContent = r.id;
      tdDeg.textContent = r.degree;
      tdBet.textContent = r.bet.toFixed(3);
      tdClose.textContent = r.close.toFixed(3);
      tr.appendChild(tdId);
      tr.appendChild(tdDeg);
      tr.appendChild(tdBet);
      tr.appendChild(tdClose);
      centralityTableBody.appendChild(tr);
    });

    const betExtent = d3.extent(rows, (d) => d.bet);
    const betColor = d3
      .scaleLinear()
      .domain(betExtent)
      .range(["#22c55e", "#e11d48"]);

    nodeCircle
      .transition()
      .duration(600)
      .attr("fill", (d) => {
        const r = rows.find((x) => x.id === d.id);
        return r ? betColor(r.bet) : baseColorScale(d.degree);
      });
  });

  // --- Themes ---------------------------------------------------------------

  function applyTheme(theme) {
    if (theme === "radar") {
      document.body.style.background = "#000f08";
      d3.select("#graph").style(
        "background",
        "radial-gradient(circle at top left,#022c22,#020617)"
      );
      link.attr("stroke", "#22c55e");
    } else if (theme === "neon") {
      document.body.style.background = "#020617";
      d3.select("#graph").style(
        "background",
        "radial-gradient(circle at top left,#020617,#020617 35%,#020617)"
      );
      link.attr("stroke", "#38bdf8");
    } else if (theme === "gold") {
      document.body.style.background = "#111827";
      d3.select("#graph").style(
        "background",
        "radial-gradient(circle at top left,#111827,#020617)"
      );
      link.attr("stroke", "#fbbf24");
    } else {
      // space
      document.body.style.background = "#020617";
      d3.select("#graph").style(
        "background",
        "radial-gradient(circle at top left,#020617,#020617 35%,#020617)"
      );
      link.attr("stroke", "#64748b");
    }
  }

  applyTheme(themeSelect.value);
  themeSelect.addEventListener("change", () => {
    applyTheme(themeSelect.value);
  });

  // --- Export SVG -----------------------------------------------------------

  btnExportSvg.addEventListener("click", () => {
    const serializer = new XMLSerializer();
    const svgString = serializer.serializeToString(svg.node());
    const blob = new Blob([svgString], {
      type: "image/svg+xml;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "airline_graph.svg";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  });
});
