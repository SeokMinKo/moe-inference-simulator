# Hardware target presets

## Status and trust boundary

Hardware target presets identify real products and apply memory settings that map directly to simulator inputs. Mobile AP capacities and bandwidths are third-party estimates for representative configurations. Vendor links document the products. The estimated values require independent verification on the target device. They are not measured serving benchmarks and do not calibrate model-runtime timing.

Component-only GPU targets do not define the host system. Selecting one therefore preserves host RAM, host DRAM bandwidth, effective PCIe bandwidth, SSD bandwidth/latency, queue depth, and runtime timing already entered by the user.

## Presets

| Target | Applied fields | Preserved manual fields | Product source |
|---|---|---|---|
| NVIDIA DGX Spark · 128 GB | Unified; host 128 GB; DRAM 273 GB/s | Effective SSD BW, latency/QD, runtime compute | https://www.nvidia.com/en-us/products/workstations/dgx-spark/ |
| Apple MacBook Pro · M5 Max · 128 GB | Unified; host 128 GB; DRAM 614 GB/s | Effective SSD BW, latency/QD, runtime compute | https://support.apple.com/en-us/126318 |
| Apple Mac Studio · M3 Ultra · 512 GB | Unified; host 512 GB; DRAM 819 GB/s | Effective SSD BW, latency/QD, runtime compute | [512 GB unified memory](https://www.apple.com/newsroom/2025/03/apple-reveals-m3-ultra-taking-apple-silicon-to-a-new-extreme/); [819 GB/s memory bandwidth](https://support.apple.com/en-us/122211) |
| NVIDIA GeForce RTX 5090 · 32 GB | Discrete; VRAM 32 GB | Host RAM/DRAM, effective PCIe, SSD service values, runtime compute | https://www.nvidia.com/en-us/geforce/graphics-cards/50-series/rtx-5090/ |
| AMD Radeon PRO W7900 · 48 GB | Discrete; VRAM 48 GB | Host RAM/DRAM, effective PCIe, SSD service values, runtime compute | https://www.amd.com/en/products/graphics/workstations/radeon-pro/w7900.html |
| Snapdragon X2 Elite Extreme | Unified, host 64 GB, DRAM 228 GB/s | SSD BW, latency/QD, runtime compute | https://www.qualcomm.com/laptops/products/snapdragon-x2-elite |
| Snapdragon X2 Elite | Unified, host 64 GB, DRAM 152 GB/s | SSD BW, latency/QD, runtime compute | https://www.qualcomm.com/laptops/products/snapdragon-x2-elite |
| AMD Ryzen AI Max+ 395 · Strix Halo | Unified, host 128 GB, DRAM 256 GB/s | SSD BW, latency/QD, runtime compute | https://www.amd.com/en/products/processors/desktops/ryzen/ryzen-ai-halo/ryzen-ai-max-plus-395.html |
| Intel Core Ultra Series 3 (Panther Lake) | Unified, host 64 GB, DRAM 153.6 GB/s | SSD BW, latency/QD, runtime compute | https://www.intel.com/content/www/us/en/products/details/processors/core-ultra.html |
| Intel Core Ultra Series 2 (Lunar Lake) | Unified, host 32 GB, DRAM 136.5 GB/s | SSD BW, latency/QD, runtime compute | https://www.intel.com/content/www/us/en/products/details/processors/core-ultra/series-2.html |
| Snapdragon 8 Elite Gen 5 | Unified, host 16 GB, DRAM 84.8 GB/s (third-party estimate) | SSD BW, latency/QD, runtime compute | https://www.qualcomm.com/products/mobile/snapdragon/smartphones/snapdragon-8-series-mobile-platforms/snapdragon-8-elite-gen-5 |
| Snapdragon 8 Elite | Unified, host 16 GB, DRAM 84.8 GB/s (third-party estimate) | SSD BW, latency/QD, runtime compute | https://www.qualcomm.com/products/mobile/snapdragon/smartphones/snapdragon-8-series-mobile-platforms/snapdragon-8-elite-mobile-platform |
| MediaTek Dimensity 9500 | Unified, host 16 GB, DRAM 85.3 GB/s (third-party estimate) | SSD BW, latency/QD, runtime compute | https://www.mediatek.com/products/smartphones/mediatek-dimensity-9500 |
| Apple A19 Pro | Unified, host 12 GB, DRAM 75.8 GB/s (third-party estimate) | SSD BW, latency/QD, runtime compute | https://www.apple.com/iphone-17-pro/specs/ |
| NVIDIA RTX PRO 6000 Blackwell Workstation (96 GB) | Discrete, VRAM 96 GB | Host RAM/DRAM, effective PCIe, SSD BW, latency/QD, runtime compute | https://www.nvidia.com/en-us/products/workstations/professional-desktop-gpus/rtx-pro-6000/ |
| AMD Radeon AI PRO R9700 (32 GB) | Discrete, VRAM 32 GB | Host RAM/DRAM, effective PCIe, SSD BW, latency/QD, runtime compute | https://www.amd.com/en/products/graphics/workstations/radeon-ai-pro/ai-9000-series/amd-radeon-ai-pro-r9700.html |
| NVIDIA Jetson AGX Thor (128 GB) | Unified, host 128 GB, DRAM 273 GB/s | SSD BW, latency/QD, runtime compute | https://www.nvidia.com/en-us/autonomous-machines/embedded-systems/jetson-thor/ |

## Why some fields remain manual

- Vendor peak GPU-memory bandwidth is not the simulator's host `DRAM bandwidth` field for a discrete GPU.
- A PCIe generation is not an empirical effective transfer rate for a particular host/runtime.
- Advertised sequential SSD throughput is not automatically the effective random/service bandwidth of Expert loading.
- Product FLOPS/TOPS do not uniquely determine attention or Expert kernel latency.

Unsupported conversions are therefore left unchanged rather than presented as product facts.
