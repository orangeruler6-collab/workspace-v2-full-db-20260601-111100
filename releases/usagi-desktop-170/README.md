# 乌萨奇工作台 Windows 1.7.0 源码增量

合并 1.4 至 1.7 的对话、播放器、原文分段、精修与原地导出、桌宠更新。清单覆盖 123 项功能变更和 7 项版本与构建变更。`changes.patch` 仅收录 82 个既有文件的差异行。`added/` 载有 35 个新增文件。另 13 项内部素材仅在 `manifest.json` 中记录路径与校验值。

## 还原与核对

准备 Python 3.9 以上。`OLD` 指向本次合并前的部署源码根目录。`TEAM` 为内部素材根目录，需在其下保留 `apps/usagi-desktop/src/pet/hakimi3d/` 的目录结构。从团队留档的 1.7.0 源码取齐该目录。R83 的 `maomao-assistant/desktop/assets/mascots/hakimi3d/` 可提供同哈希的 GLB、引擎与 9 张备用图，`pet-pack.json` 和 `THREE-LICENSE.txt` 则从团队 1.7.0 留档取得。

```sh
python prepare.py --base OLD --internal TEAM --out OVERLAY
python prepare.py --verify OVERLAY
python prepare.py --reverse OVERLAY --out PREVIOUS
```

使用全新的输出目录。正向命令核验基线并还原 130 个文件，按清单恢复原始换行。将增量应用于 `OLD` 的干净副本后，可用 `--verify` 检查副本。逆向命令只还原 82 个旧文件。回退时沿用完整的 `OLD` 副本，或在独立工作副本中恢复旧文件并排除清单中 `before` 为空的 48 项。工具不修改输入，不执行构建或发布。

沿用团队原有依赖和构建环境，包含 FFmpeg 8.1.1 essentials 的程序和许可。此包不含安装包、业务库、登录数据、环境配置及生产发布脚本。`verification.json` 记录本次重建检查。真实 CLI 对话依赖本机登录。MP4 直接合成暂不支持旋转、圆角、滤镜、转场和通用片段动画。
