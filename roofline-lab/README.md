# Roofline Lab 2.1 · Separate Prefill and Decode Rooflines

Self-contained HTML teaching simulator. Open [`index.html`](index.html) in a browser or access the GitHub Pages route `/roofline-lab/` after Pages deployment.

## Components

- **Memory / transfer:** UFS 5.0, PCIe 5.0/6.0 x16, LPDDR5X 4/6×16-bit, LPDDR6 4/6×24-bit, HBM3E H200/B200, HBF Grade 1/3.
- **Compute:** Qualcomm Hexagon (Snapdragon X Elite / X2 Elite), MediaTek Genio 700/1200, NVIDIA H200/B200, Google TPU v6e/TPU7x, OpenAI/Broadcom Jalapeño (manual peak only), custom.
- **Models:** Qwen4-35B-A3B (default, 35B backbone + 20.5B PLE, 3.8B active), DeepSeek V4.1 Flash (552B backbone + 196B Engram, 16B decode active), Qwen3.8 Flash Next (125B backbone + 51B n-gram, 6B active).
- **Outputs:** Prefill input tokens/s and Decode output TPS shown separately for each model, approximate Prefill duration and Decode TPOT, two independent Roofline plots with non-overlapping external model legends and proximity-spread markers, selectable phase Batch sweep, footprint-versus-capacity, model bottleneck, SVG export (Decode) and shareable URL query settings.

## Qwen4 main model

The Qwen4 card uses the [Inference Lab architecture assumptions](../docs/unification/review.md). The 35B backbone is split into a shared trunk and an expert pool, with 8 of 256 experts active per token. Every token reads one 4,096-byte PLE row. Weight storage uses the selected nominal bit width, so sizing differs from the specific quantized files in the main dashboard.

The FP16 estimate includes 20,480 KV bytes per token and one 2,560-byte index entry per four tokens per sequence. Decode reads up to 2,048 KV rows plus the index. Capacity also reserves one FP32 recurrent state per sequence. The model omits recurrent state traffic.

New links explicitly include `selected=qwen4` for Qwen4. Existing `selected=qwen` links still select Qwen3.8. The hidden GLM-5.3 Flash preset stays in the catalog. Older links targeting it retain their hardware and workload and open Qwen4 with a notice.

## Important modeling assumptions

These results are **not real measured inference benchmarks**, and must not be quoted as expected physical-device TPS:

1. Each memory preset models a single *logical data supply path*. UFS/PCIe represents a weight streaming transfer, **not an ALU-readable DRAM/HBM**. HBF is a bandwidth/technology what-if. The selected Compute and Memory devices are not assumed physically compatible or officially supported.
2. Compute is given in device-published peak INT8-class TOPS (NPU) or BF16 dense TFLOPS (GPU/TPU). Comparison assumes an **abstract equivalent operation** per scalar operation; it does not mean INT8 TOPS and BF16 FLOPS predict equal throughput for any checkpoint. The slider for compute efficiency partially reflects this uncertainty, not a real calibration.
3. FLOPs per decode step approximate `2 × active billion parameters × batch × 1e9 × [1+small attention factor]`. For a layer with shared weights and uniformly routed experts, transferred weight bytes approximate `shared + union(experts across B tokens)`, not `active × B` bytes.
4. Independent expert routing assumes `unique = E × (1 − (1 − k/E)^B)` selected experts across batch. Other options assume identical expert sets or disjoint worst-case union.
5. Transferred bytes per decode step include approximate main weights at selected bit width, approximate attention KV reads and assumed sparse n-gram/Engram accesses. **Additional runtime costs, tensor layouts, kernel support, attention cache behavior, host transfers, network, DMA and storage random I/O are not modeled.**
6. Aggregate TPS estimate `B / max(operations/effective_compute, transferred_bytes/effective_bandwidth)`. Per-request TPS = aggregate/B. This is an **optimistic analytical ceiling**, not a measured or guaranteed achievable throughput.
7. Total weight footprint includes all main and extra parameter tables (at user-selected weight bits) plus model-dependent KV per context length and 8% capacity margin. If the selected tier cannot hold the total, the model marks **capacity exceeded** and TPS remains a *hypothetical bound only*, not executable without sharding/caching/offloading.
8. Memory device figures are spec/theoretical bandwidth. LPDDR5X 8.533 Gb/s per pin and LPDDR6 10.667 Gb/s per pin with 8/9 payload efficiency are **explicit model assumptions**, not guaranteed per-SoC configurations. PCIe x16 is one-way link approximation, not an SSD read rate. HBF numbers are from an OCP draft speed-grade table and do not represent measured sustained bandwidth.
9. Jalapeño is publicly announced but has no verified TOPS value in the included sources. The preset shows an unavailable estimate until a custom compute peak is entered.

## How Prefill and Decode differ (v2.1)

- **Decode:** generates one output token per sequence per step. Aggregate output TPS = `batch / max(decode_compute_seconds, decode_memory_seconds)`. The displayed TPOT estimate equals that step duration; it excludes runtime overhead and requests may be grouped by a real scheduler differently.
- **Prefill:** processes the selected **prompt tokens per request**, distinct from the **existing decode context**. Total input tokens are `N = batch × prompt_tokens`. Analytical input tok/s = `N / max(prefill_compute_seconds, prefill_memory_seconds)`. Prefill duration is a phase estimate, **not full TTFT**.
- The Prefill model counts `2 × active_parameters × N` operations with a small heuristic factor. Its memory traffic assumes shared weights plus the expert union over the **entire prompt** can be reused ideally, with simplified KV writes and sparse lookup reads. This is an **optimistic upper-bound abstraction**, especially on storage/interconnects: real prefill may re-fetch weights per tile/chunk and incur nontrivial attention/activation traffic.
- The same configurable effective compute and bandwidth assumptions apply to both phases for comparison; **actual Prefill kernel efficiency normally differs from Decode**, and no calibration is claimed.
- Each phase has a separate Roofline curve and dots. Exact marker coordinates retain mathematical meaning; if model markers would collide at chart resolution, small visually displaced marker symbols are connected back to their original coordinates. Numeric AI and TPS are shown outside the plot in a model legend. Click a marker or legend to select a model. Hover/focus shows detailed values.
- Batch sweep has a **Decode/Prefill selector**; its Y-axis is aggregate output tokens/s in Decode and aggregate input tokens/s in Prefill. These are **not interchangeable performance numbers**.

## Model source material

- https://deepseek.com/en/news/deepseek-v4-1-flash/
- https://github.com/QwenLM/Qwen3.8-Flash-Next
- https://huggingface.co/Qwen/Qwen4-35B-A3B

## Hardware source material

- https://news.samsungsemiconductor.com/global/samsung-unveils-industrys-most-powerful-ufs-5-0-solution-for-next-gen-on-device-ai-applications/
- https://pcisig.com/pci-express-6.0-specification
- https://my.micron.com/about/blog/memory/dram/lpddr6-enabling-scalable-power-efficient-memory-systems-for-data-centers
- https://news.skhynix.com/en/hbf-at-fms-2026/
- https://www.qualcomm.com/laptops/products/snapdragon-x2-elite
- https://genio.mediatek.com/genio-1200
- https://www.nvidia.com/en-us/data-center/hgx/
- https://docs.cloud.google.com/compute/docs/tpus/tpu-machines
- https://openai.com/index/openai-broadcom-jalapeno-inference-chip/

All referenced 2026 disclosures evaluated as of 2026-11-23. Model behavior is a teaching estimate only.