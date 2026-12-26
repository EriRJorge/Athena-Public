# The Sopheclian Neural Mode (SNM)

SNM is an experimental, local-only associative memory model. Concepts are
represented as spatial macro-nodes that move under activation, form weighted
links when co-activated nearby, and merge when their positions cross a
coalescence threshold. It is a prototype architecture, not a neuroscience
claim, production database, or autonomous action engine.

## Four-element node state

| State | Meaning |
| --- | --- |
| **Position** `pᵢ ∈ R²` (or `R³` in Python) | Spatial location used for proximity, force, and neighbor queries |
| **Connections** `wᵢⱼ` | Sparse, symmetric adjacency mapping with bounded signed edge weights |
| **Mass** `mᵢ ≥ 1` | Number of micro-nodes represented by a macro-node; also supplies inertia |
| **Activation** `aᵢ ∈ [0, 1]` | Current signal level, raised by thought pulses and reduced by decay |

Each macro-node also retains the set of concept labels that coalesced into it.
When nodes merge, their concepts, sessions, and edges are consolidated, their
mass is summed, and their new position is their mass-weighted center.

## Core rules

### Distance-modulated propagation

For a signal sent from node `i` to neighbor `j`:

```text
S(i → j) = c(i,j) · w(i,j) · exp(-α · d(i,j))
```

`c(i,j)` is the source activation in this prototype, `w(i,j)` is the edge
weight, `α` controls distance decay, and `d(i,j)` is Euclidean distance.
Negative weights act as inhibitory signals.

### Motion and learning

- **Attraction:** nodes activated together move toward each other, with force
  scaled by connection weight and activation.
- **Repulsion:** unrelated or inhibitory nodes receive a small separating
  force to limit collapse into a single cluster.
- **Inertia:** displacement is divided by mass, so larger macro-nodes move
  more slowly.
- **Proximity-gated growth:** co-active, unlinked nodes inside radius `R`
  create a new weighted edge.
- **Metabolic pruning:** edge weights decay each tick, with a greater decay
  contribution at longer distances. Edges below a minimum magnitude are
  removed.
- **Coalescence:** nodes closer than `ε_merge` combine; fission is reserved as
  a future safety mechanism and is not implemented in this prototype.

## Python prototype

The CLI is deterministic and consumes only a synthetic stream of concept
pairs. It has no network client, provider integration, shell-execution hook,
or access to personal data.

Requires Python 3.11+ and NumPy:

```powershell
py -m pip install -r .\snm\requirements.txt
python .\snm\prototype.py --steps 120 --export .\snm_snapshot.json
```

The console reports initial/final node counts, edges, merges, compression, and
a short-term movement-based cluster stability estimate. The optional export is
a JSON snapshot of the synthetic graph. The snapshot path is chosen explicitly
by the caller. `matplotlib` is not required by the CLI; it may be installed
separately for future notebook visualizations.

## Standalone visualizer

Open [`visualizer.html`](visualizer.html) directly in a modern browser. No
build, dependency installation, server, or network connection is needed. The
Canvas simulation includes play, pause, single-step, reset, physics sliders,
comma-separated thought pulses, node/edge telemetry, link flashes, and merge
animations. All concepts are synthetic unless entered into the local page; the
visualizer keeps them in page memory only and does not persist or transmit
them.

## A.T.H.E.N.A. memory adapter

The optional TypeScript adapter is
[`runtime-ts/src/adapters/snm-memory.ts`](../runtime-ts/src/adapters/snm-memory.ts).
`AthenaCore` accepts the `IMemoryStore` interface and uses the standard
in-memory `MemoryStore` by default; select SNM explicitly to use spatial
associations. In the web console choose **SNM · Experimental** under
**Memory** and evaluate commands to inspect the `Memory Hits` trace.

The TypeScript adapter is bounded and process-local. It stores no files and
does not call a provider or external service. The standard memory adapter
remains the fallback.
