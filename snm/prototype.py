"""Local, deterministic demonstration of the Sopheclian Neural Mode graph."""

from __future__ import annotations

import argparse
import json
from dataclasses import dataclass, field
from pathlib import Path
from typing import Iterable

import numpy as np
from numpy.typing import NDArray

FloatVector = NDArray[np.float64]


@dataclass
class SNMNode:
    """A macro-node representing one or more coalesced concepts."""

    node_id: int
    position: FloatVector
    mass: int = 1
    activation: float = 0.0
    connections: dict[int, float] = field(default_factory=dict)
    concepts: set[str] = field(default_factory=set)


@dataclass(frozen=True)
class SNMParameters:
    """Tunable graph physics with conservative local-demo defaults."""

    attraction: float = 0.12
    repulsion: float = 0.018
    connection_radius: float = 16.0
    merge_threshold: float = 1.25
    distance_decay: float = 0.025
    pruning_rate: float = 0.003
    pruning_threshold: float = 0.035
    activation_decay: float = 0.78


class SNMGraph:
    """Two-dimensional spatial concept graph with weighted coalescence."""

    def __init__(
        self,
        concepts: Iterable[str] = (),
        *,
        dimension: int = 2,
        seed: int = 17,
        parameters: SNMParameters | None = None,
    ) -> None:
        if dimension not in (2, 3):
            raise ValueError("SNM positions support two or three dimensions.")
        self.dimension = dimension
        self.parameters = parameters or SNMParameters()
        self._rng = np.random.default_rng(seed)
        self.nodes: dict[int, SNMNode] = {}
        self.concept_index: dict[str, int] = {}
        self._next_id = 0
        self.initial_node_count = 0
        self.merges_executed = 0
        self._movement_history: list[float] = []
        for concept in concepts:
            self.add_node(concept)
        self.initial_node_count = len(self.nodes)

    def add_node(self, concept: str, position: Iterable[float] | None = None) -> int:
        """Create a unit-mass concept node unless it already exists."""
        clean = self._clean_concept(concept)
        if clean in self.concept_index:
            return self.concept_index[clean]
        if position is None:
            point = self._rng.uniform(-48.0, 48.0, size=self.dimension).astype(np.float64)
        else:
            point = np.asarray(tuple(position), dtype=np.float64)
            if point.shape != (self.dimension,) or not np.isfinite(point).all():
                raise ValueError(f"position must have {self.dimension} finite coordinates.")
        node_id = self._next_id
        self._next_id += 1
        self.nodes[node_id] = SNMNode(node_id=node_id, position=point, concepts={clean})
        self.concept_index[clean] = node_id
        return node_id

    def coactivate(self, concepts: Iterable[str]) -> None:
        """Activate a concept set together and advance one learning tick."""
        clean_concepts = list(dict.fromkeys(self._clean_concept(value) for value in concepts))
        if not clean_concepts:
            return
        active_ids = {self.add_node(concept) for concept in clean_concepts}
        for node in self.nodes.values():
            node.activation *= self.parameters.activation_decay
        for node_id in active_ids:
            self.nodes[node_id].activation = 1.0
        self.step(active_ids)

    def step(self, active_ids: set[int] | None = None) -> None:
        """Advance signal propagation, forces, growth, pruning, and merging."""
        active = active_ids or set()
        nodes = list(self.nodes.values())
        forces = {node.node_id: np.zeros(self.dimension, dtype=np.float64) for node in nodes}
        signals = {node.node_id: 0.0 for node in nodes}

        for source in nodes:
            for target_id, weight in source.connections.items():
                target = self.nodes.get(target_id)
                if target is None:
                    continue
                separation = float(np.linalg.norm(target.position - source.position))
                signal = source.activation * weight * np.exp(-self.parameters.distance_decay * separation)
                signals[target_id] += float(signal)

        for node in nodes:
            if node.node_id not in active:
                node.activation = float(np.clip(
                    node.activation * self.parameters.activation_decay + 0.12 * signals[node.node_id],
                    0.0,
                    1.0,
                ))

        for left_index, left in enumerate(nodes):
            for right in nodes[left_index + 1:]:
                delta = right.position - left.position
                separation = float(np.linalg.norm(delta))
                if separation <= 1e-9:
                    continue
                both_active = left.node_id in active and right.node_id in active
                weight = left.connections.get(right.node_id, 0.2)
                if both_active and weight >= 0:
                    magnitude = (
                        self.parameters.attraction
                        * max(0.1, weight)
                        * left.activation
                        * right.activation
                        * min(separation, 12.0)
                    )
                elif separation < self.parameters.connection_radius * 1.5:
                    magnitude = -self.parameters.repulsion * min(separation, 12.0) / max(1.0, separation**2)
                else:
                    continue
                force = delta / separation * magnitude
                forces[left.node_id] += force
                forces[right.node_id] -= force

        total_movement = 0.0
        for node in nodes:
            before = node.position.copy()
            node.position += forces[node.node_id] / node.mass
            total_movement += float(np.linalg.norm(node.position - before))
        self._movement_history.append(total_movement / max(1, len(nodes)))
        self._movement_history = self._movement_history[-30:]

        self._grow_connections(active)
        self._decay_connections()
        self._merge_close_nodes()

    def _grow_connections(self, active: set[int]) -> None:
        active_nodes = [self.nodes[node_id] for node_id in active if node_id in self.nodes]
        for left_index, left in enumerate(active_nodes):
            for right in active_nodes[left_index + 1:]:
                if right.node_id in left.connections:
                    continue
                if self._distance(left, right) <= self.parameters.connection_radius:
                    left.connections[right.node_id] = 0.22
                    right.connections[left.node_id] = 0.22

    def _decay_connections(self) -> None:
        visited: set[tuple[int, int]] = set()
        for node in list(self.nodes.values()):
            for neighbor_id, weight in list(node.connections.items()):
                edge = tuple(sorted((node.node_id, neighbor_id)))
                if edge in visited:
                    continue
                visited.add(edge)
                neighbor = self.nodes.get(neighbor_id)
                if neighbor is None:
                    node.connections.pop(neighbor_id, None)
                    continue
                separation = self._distance(node, neighbor)
                decay = self.parameters.pruning_rate * (1.0 + self.parameters.distance_decay * separation)
                new_weight = weight * (1.0 - decay)
                if abs(new_weight) < self.parameters.pruning_threshold:
                    node.connections.pop(neighbor_id, None)
                    neighbor.connections.pop(node.node_id, None)
                else:
                    node.connections[neighbor_id] = new_weight
                    neighbor.connections[node.node_id] = new_weight

    def _merge_close_nodes(self) -> None:
        merged = True
        while merged:
            merged = False
            nodes = list(self.nodes.values())
            for left_index, left in enumerate(nodes):
                right = next(
                    (candidate for candidate in nodes[left_index + 1:]
                     if self._distance(left, candidate) < self.parameters.merge_threshold),
                    None,
                )
                if right is not None:
                    self._merge(left, right)
                    self.merges_executed += 1
                    merged = True
                    break

    def _merge(self, left: SNMNode, right: SNMNode) -> None:
        left_mass = left.mass
        right_mass = right.mass
        total_mass = left_mass + right_mass
        left.position = (left.position * left_mass + right.position * right_mass) / total_mass
        left.mass = total_mass
        left.activation = max(left.activation, right.activation)
        left.concepts.update(right.concepts)
        for concept in right.concepts:
            self.concept_index[concept] = left.node_id
        for neighbor_id, right_weight in right.connections.items():
            if neighbor_id == left.node_id:
                continue
            neighbor = self.nodes.get(neighbor_id)
            if neighbor is None:
                continue
            left_weight = left.connections.get(neighbor_id, 0.0)
            merged_weight = (left_weight * left_mass + right_weight * right_mass) / total_mass
            left.connections[neighbor_id] = merged_weight
            neighbor.connections.pop(right.node_id, None)
            neighbor.connections[left.node_id] = merged_weight
        left.connections.pop(right.node_id, None)
        self.nodes.pop(right.node_id, None)

    def metrics(self) -> dict[str, float | int]:
        """Return compact, JSON-safe graph and short-term stability telemetry."""
        edge_count = sum(len(node.connections) for node in self.nodes.values()) // 2
        mean_motion = float(np.mean(self._movement_history)) if self._movement_history else 0.0
        return {
            "initial_node_count": self.initial_node_count,
            "final_node_count": len(self.nodes),
            "total_edges": edge_count,
            "merges_executed": self.merges_executed,
            "compression_ratio": round(self.initial_node_count / max(1, len(self.nodes)), 3),
            "cluster_stability": round(1.0 / (1.0 + mean_motion), 4),
            "largest_macro_node": max((node.mass for node in self.nodes.values()), default=0),
        }

    def snapshot(self) -> dict[str, object]:
        """Build a deterministic, serializable graph snapshot."""
        return {
            "schema_version": "1.0",
            "engine": "SNM-local-prototype",
            "dimension": self.dimension,
            "metrics": self.metrics(),
            "nodes": [
                {
                    "id": node.node_id,
                    "concepts": sorted(node.concepts),
                    "position": [round(float(value), 5) for value in node.position],
                    "mass": node.mass,
                    "activation": round(node.activation, 5),
                    "connections": [
                        {"target": target, "weight": round(weight, 5)}
                        for target, weight in sorted(node.connections.items())
                    ],
                }
                for node in sorted(self.nodes.values(), key=lambda item: item.node_id)
            ],
        }

    @staticmethod
    def _distance(left: SNMNode, right: SNMNode) -> float:
        return float(np.linalg.norm(right.position - left.position))

    @staticmethod
    def _clean_concept(value: str) -> str:
        concept = value.strip().lower()
        if not concept or len(concept) > 160 or any(ord(char) < 32 for char in concept):
            raise ValueError("Concepts must contain 1-160 printable characters.")
        return concept


SYNTHETIC_PAIRS = (
    ("calendar", "meeting"),
    ("meeting", "agenda"),
    ("code review", "pull request"),
    ("code review", "quality"),
    ("release", "deployment"),
    ("deployment", "production"),
    ("calendar", "agenda"),
    ("pull request", "quality"),
    ("release", "deployment"),
    ("meeting", "agenda"),
)


def run_demo(steps: int) -> SNMGraph:
    concepts = sorted({concept for pair in SYNTHETIC_PAIRS for concept in pair})
    demo_parameters = SNMParameters(attraction=0.4, connection_radius=24.0, merge_threshold=2.0)
    graph = SNMGraph(concepts, seed=23, parameters=demo_parameters)
    for tick in range(steps):
        graph.coactivate(SYNTHETIC_PAIRS[tick % len(SYNTHETIC_PAIRS)])
    return graph


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--steps", type=int, default=120, help="number of synthetic co-activation ticks")
    parser.add_argument("--export", type=Path, help="optional path for a JSON graph snapshot")
    args = parser.parse_args()
    if args.steps < 1 or args.steps > 100_000:
        parser.error("--steps must be between 1 and 100000")

    graph = run_demo(args.steps)
    metrics = graph.metrics()
    print("Sopheclian Neural Mode - local synthetic demonstration")
    print(f"Initial nodes: {metrics['initial_node_count']}")
    print(f"Final macro-nodes: {metrics['final_node_count']}")
    print(f"Total edges: {metrics['total_edges']}")
    print(f"Merges executed: {metrics['merges_executed']}")
    print(f"Compression ratio: {metrics['compression_ratio']}x")
    print(f"Cluster stability: {metrics['cluster_stability']}")
    if args.export:
        args.export.parent.mkdir(parents=True, exist_ok=True)
        args.export.write_text(json.dumps(graph.snapshot(), indent=2) + "\n", encoding="utf-8")
        print(f"Snapshot exported to: {args.export}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
