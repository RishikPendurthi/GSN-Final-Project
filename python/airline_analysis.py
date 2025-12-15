import pandas as pd
import networkx as nx
import matplotlib.pyplot as plt
from math import radians, sin, cos, asin, sqrt
from pathlib import Path

BASE = Path(__file__).resolve().parent
DATA_DIR = BASE.parent / "web" / "datasets"   # adjust if different

ROUTES_CSV = DATA_DIR / "world_airline_routes.csv"
COORDS_CSV = DATA_DIR / "world_airport_coords.csv"


def haversine_miles(lat1, lon1, lat2, lon2):
    R = 3958.8
    lat1, lon1, lat2, lon2 = map(radians, (lat1, lon1, lat2, lon2))
    dlat = lat2 - lat1
    dlon = lon2 - lon1
    a = sin(dlat / 2) ** 2 + cos(lat1) * cos(lat2) * sin(dlon / 2) ** 2
    c = 2 * asin(sqrt(a))
    return R * c


def build_graph():
    routes = pd.read_csv(ROUTES_CSV)
    coords = pd.read_csv(COORDS_CSV)

    G = nx.Graph()
    for _, row in coords.iterrows():
        G.add_node(
            row["airport"].strip(),
            lat=float(row["lat"]),
            lon=float(row["lon"]),
            city=row.get("city", ""),
            country=row.get("country", ""),
        )

    for _, row in routes.iterrows():
        s = row["source"].strip()
        t = row["target"].strip()
        if s in G.nodes and t in G.nodes:
            G.add_edge(s, t)

    return G


def draw_graph(G, title="Airline Graph"):
    plt.figure(figsize=(10, 8))
    # Better spacing: higher k, more iterations
    pos = nx.spring_layout(G, k=0.8, iterations=300, seed=42)

    degrees = dict(G.degree())
    max_deg = max(degrees.values())
    sizes = [200 + 50 * degrees[n] for n in G.nodes()]

    # color by degree
    cmap = plt.cm.plasma
    norm_vals = [degrees[n] / max_deg for n in G.nodes()]
    colors = [cmap(v) for v in norm_vals]

    nx.draw_networkx_edges(G, pos, alpha=0.4, width=1.0)
    nx.draw_networkx_nodes(G, pos, node_size=sizes, node_color=colors, linewidths=0.8, edgecolors="black")
    nx.draw_networkx_labels(G, pos, font_size=7)

    plt.title(title)
    plt.axis("off")
    plt.tight_layout()
    plt.show()


def bfs(G, start):
    visited = set([start])
    order = []
    tree_edges = []
    from collections import deque
    q = deque([start])

    while q:
        u = q.popleft()
        order.append(u)
        for v in sorted(G.neighbors(u)):
            if v not in visited:
                visited.add(v)
                tree_edges.append((u, v))
                q.append(v)
    return order, tree_edges


def dfs(G, start):
    visited = set()
    order = []
    tree_edges = []

    def _dfs(u):
        visited.add(u)
        order.append(u)
        for v in sorted(G.neighbors(u)):
            if v not in visited:
                tree_edges.append((u, v))
                _dfs(v)

    _dfs(start)
    return order, tree_edges


def shortest_path(G, src, dst):
    try:
        return nx.shortest_path(G, src, dst)
    except nx.NetworkXNoPath:
        return None


def clustering_and_centrality(G):
    # communities
    communities = list(nx.algorithms.community.greedy_modularity_communities(G))
    print(f"Detected {len(communities)} communities.")
    largest = max(communities, key=len)
    print(f"Largest community size: {len(largest)}")

    # centrality
    deg = dict(G.degree())
    bet = nx.betweenness_centrality(G)
    clo = nx.closeness_centrality(G)

    print("\nTop 8 airports by betweenness centrality:")
    top = sorted(bet.items(), key=lambda x: x[1], reverse=True)[:8]
    for i, (node, val) in enumerate(top, start=1):
        print(f"{i}. {node:15s}  degree={deg[node]:2d}  bet={val:.3f}  clo={clo[node]:.3f}")


def distance_between(G, a, b):
    na = G.nodes[a]
    nb = G.nodes[b]
    d = haversine_miles(na["lat"], na["lon"], nb["lat"], nb["lon"])
    print(f"Great-circle distance {a} – {b}: {d:.1f} miles")
    return d


def draw_path(G, path, title="Shortest Path"):
    if not path:
        print("No path to draw.")
        return

    plt.figure(figsize=(10, 8))
    pos = nx.spring_layout(G, k=0.8, iterations=300, seed=42)

    edges = list(G.edges())
    nx.draw_networkx_edges(G, pos, alpha=0.15, width=0.8, edge_color="#999")

    path_edges = list(zip(path[:-1], path[1:]))
    nx.draw_networkx_edges(G, pos, edgelist=path_edges, width=2.5, edge_color="#a855f7")

    nx.draw_networkx_nodes(G, pos, node_color="#0ea5e9", node_size=180, edgecolors="black")
    nx.draw_networkx_nodes(G, pos, nodelist=path, node_color="#f97316", node_size=260, edgecolors="black")

    nx.draw_networkx_labels(G, pos, font_size=7)

    plt.title(title + f" (length {len(path)-1})")
    plt.axis("off")
    plt.tight_layout()
    plt.show()


if __name__ == "__main__":
    G = build_graph()
    print(f"Graph loaded: {G.number_of_nodes()} airports, {G.number_of_edges()} routes\n")

    # choose a hub as default start
    degrees = dict(G.degree())
    hub = max(degrees, key=degrees.get)
    print(f"Using hub {hub} as BFS/DFS start.\n")

    bfs_order, bfs_tree = bfs(G, hub)
    dfs_order, dfs_tree = dfs(G, hub)
    print(f"BFS order length: {len(bfs_order)}")
    print(f"DFS order length: {len(dfs_order)}\n")

    clustering_and_centrality(G)

    # example distance + shortest path
    src, dst = "JFK-NewYork", "SYD-Sydney"
    if src in G and dst in G:
        print()
        distance_between(G, src, dst)
        sp = shortest_path(G, src, dst)
        if sp:
            print("Shortest path:", " -> ".join(sp))
            draw_path(G, sp, title=f"Shortest Path {src} – {dst}")
        else:
            print("No path between these airports in this graph.\n")

    # final overview drawing
    draw_graph(G, title="Worldwide Airline Routes – Spaced Layout")
