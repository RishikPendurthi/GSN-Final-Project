"""Airline BFS / DFS / Clustering / Centrality Demo (Python)

Usage:
  1. Install deps:  pip install -r requirements.txt
  2. Run:          python airline_bfs_dfs_clustering.py

This script:
  - Loads the same airline routes CSV as the web project.
  - Builds an undirected NetworkX graph.
  - Lets you run BFS / DFS from a chosen airport.
  - Computes simple label-propagation clustering.
  - Computes centrality (degree, betweenness, closeness).
  - Saves a PNG visualization.
"""

import networkx as nx
import pandas as pd
import matplotlib.pyplot as plt
from pathlib import Path
from collections import deque

BASE = Path(__file__).resolve().parent.parent
DATA_DIR = BASE / "web" / "datasets"

ROUTES_CSV = DATA_DIR / "world_airline_routes.csv"
COORDS_CSV = DATA_DIR / "world_airport_coords.csv"


def load_graph():
    df = pd.read_csv(ROUTES_CSV)
    G = nx.from_pandas_edgelist(df, "source", "target", create_using=nx.Graph())
    return G


def bfs(G, start):
    visited = set([start])
    q = deque([start])
    order = []
    tree_edges = []
    while q:
        u = q.popleft()
        order.append(u)
        for v in sorted(G.neighbors(u)):
            if v not in visited:
                visited.add(v)
                q.append(v)
                tree_edges.append((u, v))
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


def label_propagation(G, max_iter=30):
    label = {n: n for n in G.nodes()}
    nodes = list(G.nodes())
    for _ in range(max_iter):
        changed = False
        for v in nodes:
            if not list(G.neighbors(v)):
                continue
            counts = {}
            for u in G.neighbors(v):
                lu = label[u]
                counts[lu] = counts.get(lu, 0) + 1
            best = label[v]
            best_count = -1
            for lab, c in counts.items():
                if c > best_count or (c == best_count and lab < best):
                    best_count = c
                    best = lab
            if best != label[v]:
                label[v] = best
                changed = True
        if not changed:
            break
    communities = {}
    for v, lab in label.items():
        communities.setdefault(lab, []).append(v)
    return list(communities.values())


def compute_centrality(G):
    deg = nx.degree_centrality(G)
    bet = nx.betweenness_centrality(G, normalized=True)
    clo = nx.closeness_centrality(G)
    rows = []
    for n in G.nodes():
        rows.append(
            {
                "airport": n,
                "degree": deg[n],
                "betweenness": bet[n],
                "closeness": clo[n],
            }
        )
    df = pd.DataFrame(rows)
    df.sort_values("betweenness", ascending=False, inplace=True)
    return df


def main():
    print(f"Loading routes from {ROUTES_CSV} ...")
    G = load_graph()
    print(f"Graph has {G.number_of_nodes()} airports and {G.number_of_edges()} routes.")

    hubs = sorted(G.degree, key=lambda x: x[1], reverse=True)
    default_start = hubs[0][0]
    print("\nTop hubs by degree:")
    for n, d in hubs[:8]:
        print(f"  {n}: degree {d}")

    user_start = input(f"Enter start airport for BFS/DFS (default {default_start}): ").strip()
    if not user_start:
        start = default_start
    else:
        if user_start not in G:
            print(f"{user_start} not in graph, using {default_start}")
            start = default_start
        else:
            start = user_start

    print("\nRunning BFS...")
    bfs_order, bfs_edges = bfs(G, start)
    print("BFS order:", " -> ".join(bfs_order))

    print("\nRunning DFS...")
    dfs_order, dfs_edges = dfs(G, start)
    print("DFS order:", " -> ".join(dfs_order))

    print("\nRunning label propagation clustering...")
    communities = label_propagation(G)
    communities.sort(key=len, reverse=True)
    print(f"Detected {len(communities)} communities.")
    for i, comm in enumerate(communities[:5], start=1):
        print(f"  Community {i}: {len(comm)} airports (example: {', '.join(comm[:5])})")

    print("\nComputing centrality metrics (degree, betweenness, closeness)...")
    cent_df = compute_centrality(G)
    print("\nTop 8 by betweenness centrality:")
    print(cent_df.head(8).to_string(index=False))

    # visualization
    print("\nCreating 'airline_bfs_dfs_clusters.png' ...")
    pos = nx.spring_layout(G, seed=42, k=0.4)

    # assign community id
    comm_id = {}
    for i, comm in enumerate(communities):
        for n in comm:
            comm_id[n] = i
    cmap = plt.get_cmap("tab10")

    plt.figure(figsize=(11, 9))
    # base edges
    nx.draw_networkx_edges(G, pos, alpha=0.25, width=0.8, edge_color="#999999")

    # BFS tree edges in green
    nx.draw_networkx_edges(
        G,
        pos,
        edgelist=bfs_edges,
        width=2.0,
        edge_color="#22c55e",
        alpha=0.9,
    )
    # DFS tree edges in orange dashed
    nx.draw_networkx_edges(
        G,
        pos,
        edgelist=dfs_edges,
        width=1.8,
        edge_color="#f97316",
        style="dashed",
        alpha=0.9,
    )

    # nodes colored by community
    node_colors = [cmap(comm_id.get(n, 0) % 10) for n in G.nodes()]
    nx.draw_networkx_nodes(
        G,
        pos,
        node_color=node_colors,
        node_size=220,
        linewidths=0.8,
        edgecolors="#0f172a",
    )

    # label only top hubs to avoid clutter
    hub_ids = {n for n, _ in hubs[:12]}
    hub_labels = {n: n for n in G.nodes() if n in hub_ids}
    nx.draw_networkx_labels(G, pos, labels=hub_labels, font_size=7)

    plt.title("Airline Network: BFS (green), DFS (orange dashed), Communities (node colors)")
    plt.axis("off")
    out_path = Path("airline_bfs_dfs_clusters.png")
    plt.tight_layout()
    plt.savefig(out_path, dpi=200)
    print(f"Saved figure to {out_path.resolve()}")


if __name__ == "__main__":
    main()
