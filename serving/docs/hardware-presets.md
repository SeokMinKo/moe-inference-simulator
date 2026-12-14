# Hardware target presets

## Status and trust boundary

Hardware target presets identify real products and apply memory settings that map directly to simulator inputs. Mobile AP capacities and bandwidths are third-party estimates for representative configurations. Vendor links document the products. The estimated values require independent verification on the target device. They are not measured serving benchmarks and do not calibrate model-runtime timing.

Component-only GPU targets do not define the host system. Selecting one therefore preserves host RAM, host DRAM bandwidth, effective PCIe bandwidth, SSD bandwidth/latency, queue depth, and runtime timing already entered by the user.

## Presets

Bandwidth reflects the installed memory configuration before efficiency adjustments. Parentheses show the platform limit. For discrete GPUs the listed bandwidth describes VRAM and leaves host DRAM bandwidth unchanged.

| Target | Representative device | Nominal bandwidth (이론 최대) | Applied fields | Preserved manual fields | Product source |
|---|---|---|---|---|---|
| NVIDIA DGX Spark · 128 GB | NVIDIA DGX Spark (GB10 · 128 GB) | 273 GB/s (이론 최대 273 GB/s) | Unified; host 128 GB, DRAM 273 GB/s | Effective SSD BW, latency/QD, runtime compute | https://www.nvidia.com/en-us/products/workstations/dgx-spark/ |
| Apple MacBook Pro · M5 Max · 128 GB | MacBook Pro 16" (M5 Max · 40-core GPU · 128 GB) | 614 GB/s (이론 최대 614 GB/s) | Unified; host 128 GB, DRAM 614 GB/s | Effective SSD BW, latency/QD, runtime compute | https://support.apple.com/en-us/126318 |
| Apple Mac Studio · M3 Ultra · 512 GB | Mac Studio (M3 Ultra · 80-core GPU · 512 GB) | 819 GB/s (이론 최대 819 GB/s) | Unified; host 512 GB, DRAM 819 GB/s | Effective SSD BW, latency/QD, runtime compute | [512 GB unified memory](https://www.apple.com/newsroom/2025/03/apple-reveals-m3-ultra-taking-apple-silicon-to-a-new-extreme/); [819 GB/s memory bandwidth](https://support.apple.com/en-us/122211) |
| NVIDIA GeForce RTX 5090 · 32 GB | NVIDIA GeForce RTX 5090 (32 GB) | VRAM 1792 GB/s (이론 최대 1792 GB/s) | Discrete; VRAM 32 GB | Host RAM/DRAM, effective PCIe, SSD service values, runtime compute | https://www.nvidia.com/en-us/geforce/graphics-cards/50-series/rtx-5090/ |
| AMD Radeon PRO W7900 · 48 GB | AMD Radeon PRO W7900 (48 GB) | VRAM 864 GB/s (이론 최대 864 GB/s) | Discrete; VRAM 48 GB | Host RAM/DRAM, effective PCIe, SSD service values, runtime compute | https://www.amd.com/en/products/graphics/workstations/radeon-pro/w7900.html |
| Snapdragon X2 Elite Extreme | ASUS Zenbook A16 (UX3607 · X2E-94/96-100) | 228 GB/s (이론 최대 228 GB/s) | Unified, host 64 GB, DRAM 228 GB/s | SSD BW, latency/QD, runtime compute | https://www.qualcomm.com/laptops/products/snapdragon-x2-elite |
| Snapdragon X2 Elite | ASUS Zenbook A14 (UX3704NA · X2E-88-100) | 152 GB/s (이론 최대 152 GB/s) | Unified, host 64 GB, DRAM 152 GB/s | SSD BW, latency/QD, runtime compute | https://www.qualcomm.com/laptops/products/snapdragon-x2-elite |
| AMD Ryzen AI Max+ 395 · Strix Halo | ASUS ROG Flow Z13 (2025) / HP ZBook Ultra G1a | 256 GB/s (이론 최대 256 GB/s) | Unified, host 128 GB, DRAM 256 GB/s | SSD BW, latency/QD, runtime compute | https://www.amd.com/en/products/processors/laptop/ryzen/ai-300-series/amd-ryzen-ai-max-plus-395.html |
| Intel Core Ultra Series 3 (Panther Lake) | ASUS Zenbook Duo (UX8407) / Lenovo Yoga Slim 7i Ultra (Core Ultra X9 388H) | 153.6 GB/s (이론 최대 153.6 GB/s) | Unified, host 64 GB, DRAM 153.6 GB/s | SSD BW, latency/QD, runtime compute | https://www.intel.com/content/www/us/en/products/details/processors/core-ultra.html |
| Intel Core Ultra Series 2 (Lunar Lake) | ASUS Zenbook S 14 (UX5406 · Core Ultra 9 288V) | 136.5 GB/s (이론 최대 136.5 GB/s) | Unified, host 32 GB, DRAM 136.5 GB/s | SSD BW, latency/QD, runtime compute | https://www.intel.com/content/www/us/en/products/details/processors/core-ultra/series-2.html |
| Snapdragon 8 Elite Gen 5 | Samsung Galaxy S26 Ultra / OnePlus 15 (16 GB) | 84.8 GB/s (이론 최대 84.8 GB/s) · third-party estimate | Unified, host 16 GB, DRAM 84.8 GB/s | SSD BW, latency/QD, runtime compute | https://www.qualcomm.com/products/mobile/snapdragon/smartphones/snapdragon-8-series-mobile-platforms/snapdragon-8-elite-gen-5 |
| Snapdragon 8 Elite | Samsung Galaxy S25 Ultra | 76.8 GB/s (이론 최대 84.8 GB/s) · third-party estimate | Unified, host 16 GB, DRAM 76.8 GB/s | SSD BW, latency/QD, runtime compute | https://www.qualcomm.com/products/mobile/snapdragon/smartphones/snapdragon-8-series-mobile-platforms/snapdragon-8-elite-mobile-platform |
| MediaTek Dimensity 9500 | vivo X300 Pro (표준 16 GB · LPDDR5X Ultra) | 76.8 GB/s (이론 최대 85.3 GB/s) · third-party estimate | Unified, host 16 GB, DRAM 76.8 GB/s | SSD BW, latency/QD, runtime compute | https://www.mediatek.com/products/smartphones/mediatek-dimensity-9500 |
| Apple A19 Pro | iPhone 17 Pro / 17 Pro Max (12 GB) | 76.8 GB/s (이론 최대 76.8 GB/s) · third-party estimate | Unified, host 12 GB, DRAM 76.8 GB/s | SSD BW, latency/QD, runtime compute | https://www.apple.com/iphone-17-pro/specs/ |
| NVIDIA RTX PRO 6000 Blackwell Workstation (96 GB) | NVIDIA RTX PRO 6000 Blackwell Workstation (600W · 96 GB) | VRAM 1792 GB/s (이론 최대 1792 GB/s) | Discrete, VRAM 96 GB | Host RAM/DRAM, effective PCIe, SSD BW, latency/QD, runtime compute | https://www.nvidia.com/en-us/products/workstations/professional-desktop-gpus/rtx-pro-6000/ |
| AMD Radeon AI PRO R9700 (32 GB) | AMD Radeon AI PRO R9700 (32 GB) | VRAM 640 GB/s (이론 최대 640 GB/s) | Discrete, VRAM 32 GB | Host RAM/DRAM, effective PCIe, SSD BW, latency/QD, runtime compute | https://www.amd.com/en/products/graphics/workstations/radeon-ai-pro/ai-9000-series/amd-radeon-ai-pro-r9700.html |
| NVIDIA Jetson AGX Thor (128 GB) | NVIDIA Jetson AGX Thor Developer Kit (T5000 · MAXN 130W · 128 GB) | 273 GB/s (이론 최대 273 GB/s) | Unified, host 128 GB, DRAM 273 GB/s | SSD BW, latency/QD, runtime compute | https://www.nvidia.com/en-us/autonomous-machines/embedded-systems/jetson-thor/ |

## Sources for numerical estimates and GPU specifications

The product links above describe the hardware. The following references document the estimates or architecture tables used by the labs. Mobile rates are estimates. Serving preserves the measured Galaxy anchors, including the unspecified theoretical bandwidth for SM8850.

| Target | Numerical basis | Reference |
|---|---|---|
| Snapdragon X2 Elite Extreme | LPDDR5X-9523 · 192-bit · 228 GB/s | [Notebookcheck · Zenbook A16 · LPDDR5X-9523](https://www.notebookcheck.net/Qualcomm-Snapdragon-X2-Elite-Extreme-Analysis-Benchmarks-Efficiency-Serious-rival-for-Apple-and-a-problem-for-AMD-Intel.1266974.0.html) |
| Snapdragon X2 Elite | LPDDR5X-9523 · 128-bit · 152 GB/s | [Notebookcheck · Zenbook A14 · LPDDR5X-9523](https://www.notebookcheck.net/Qualcomm-Snapdragon-X2-Elite-Extreme-Analysis-Benchmarks-Efficiency-Serious-rival-for-Apple-and-a-problem-for-AMD-Intel.1266974.0.html) |
| Intel Core Ultra Series 3 (Panther Lake) | LPDDR5X-9600 · 128-bit · 153.6 GB/s | [Notebookcheck · Core Ultra X9 388H](https://www.notebookcheck.net/Intel-Panther-Lake-Core-Ultra-X9-388H-performance-analysis-Outpaces-Arrow-Lake-and-exceeds-Zen-5-in-efficiency.1212583.0.html) |
| Intel Core Ultra Series 2 (Lunar Lake) | LPDDR5X-8533 · 128-bit · 136.5 GB/s | [Notebookcheck · Core Ultra 9 288V](https://www.notebookcheck.net/Intel-Core-Ultra-9-288V-Processor-Benchmarks-and-Specs.856335.0.html) |
| Snapdragon 8 Elite Gen 5 | 89.4 INT8 TOPS · 16 GB 구성 · 5300 MHz × 2 × (4 × 16 bit) ÷ 8 ≈ 84.8 GB/s | [arXiv:2606.13740 · SM8850 Hexagon NPU profiling](https://arxiv.org/html/2606.13740v1) · [Notebookcheck · Snapdragon 8 Elite Gen 5 for Galaxy](https://www.notebookcheck.net/Qualcomm-Snapdragon-8-Elite-Gen-5-for-Galaxy-Processor-Benchmarks-and-Specs.1271123.0.html) |
| Snapdragon 8 Elite | 65.25 INT8 TOPS · LPDDR5X-9600 · 4800 MHz × 2 × (4 × 16 bit) ÷ 8 = 76.8 GB/s · SoC 최대 5300 MHz | [arXiv:2606.13740 · SM8750 Hexagon NPU profiling](https://arxiv.org/html/2606.13740v1) · [Notebookcheck · Snapdragon 8 Elite for Galaxy](https://www.notebookcheck.net/Qualcomm-Snapdragon-8-Elite-for-Galaxy-Processor-Benchmarks-and-Specs.961308.0.html) |
| MediaTek Dimensity 9500 | 100 INT8 TOPS · LPDDR5X Ultra 9600 MT/s × (4 × 16 bit) ÷ 8 = 76.8 GB/s · SoC 최대 10667 MT/s | [TechInsights · Dimensity 9500 NPU 990](https://www.techinsights.com/blog/dimensity-9500-debuts-arm-c1-cores-and-dual-npu) · [vivo X300 Pro · LPDDR5X Ultra](https://www.vivo.com/en/products/param/x300-pro) |
| Apple A19 Pro | 35 INT8 TOPS · 12 GB · LPDDR5X-9600 · 9.6 Gb/s × 64 bit ÷ 8 = 76.8 GB/s (제3자 추정치) | [Wikipedia · Apple A19](https://en.wikipedia.org/wiki/Apple_A19) · [Notebookcheck · Apple A19 Pro](https://www.notebookcheck.net/Apple-A19-Pro-Processor-Benchmarks-and-Specs.1126974.0.html) |
| GeForce RTX 5090 | GDDR7 512-bit · 1792 GB/s | [NVIDIA RTX Blackwell Whitepaper · Appendix A (PDF)](https://images.nvidia.com/aem-dam/Solutions/geforce/blackwell/nvidia-rtx-blackwell-gpu-architecture.pdf) |
| DGX Spark (GB10) | 128 GB · LPDDR5X 256-bit · 273 GB/s · 1 PFLOP FP4 sparse | [NVIDIA DGX Spark · Hardware](https://docs.nvidia.com/dgx/dgx-spark/hardware.html) |
| Jetson AGX Thor | T5000 MAXN 130W · 128 GB · 273 GB/s. Dense / sparse rates are 517 / 1035 TFLOPS for FP8, 517 / 1035 TOPS for INT8 (footnote 5), and 1035 / 2070 TFLOPS for FP4. FP16 requires manual input. | [NVIDIA Jetson Thor DS-11945-001 (PDF)](https://developer.nvidia.com/downloads/assets/embedded/secure/jetson/thor/docs/jetson-thor-series-modules-datasheet_ds-11945-001.pdf) |
| RTX PRO 6000 Blackwell | 600W Workstation Edition · 96 GB GDDR7 ECC 512-bit · 1792 GB/s. Dense / sparse rates are 503.8 / 1007.6 TFLOPS for FP16/BF16, 1007.6 / 2015.2 TFLOPS for FP8, 1007.6 / 2015.2 TOPS for INT8, and 2015.2 / 4030.4 TFLOPS for FP4 (rounded to 4,000 TOPS sparse on the product page). | [NVIDIA RTX Blackwell PRO GPU Architecture · Table 4, pp. 46–47 (PDF)](https://www.nvidia.com/content/dam/en-zz/Solutions/design-visualization/quadro-product-literature/pdf/NVIDIA-RTX-Blackwell-PRO-GPU-Architecture-v1_1.pdf) |

## Why some fields remain manual

- Vendor peak GPU-memory bandwidth is not the simulator's host `DRAM bandwidth` field for a discrete GPU.
- A PCIe generation is not an empirical effective transfer rate for a particular host/runtime.
- Advertised sequential SSD throughput is not automatically the effective random/service bandwidth of Expert loading.
- Product FLOPS/TOPS do not uniquely determine attention or Expert kernel latency.

Unsupported conversions are therefore left unchanged rather than presented as product facts.
