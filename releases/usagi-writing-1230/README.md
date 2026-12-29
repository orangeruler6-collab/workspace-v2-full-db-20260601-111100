# 乌萨奇全能助手与工作台

此增量包基于 usagi-restore-1229 的已部署源码。前端支持嵌入工作台、首次使用提示、独立窗口、个人项目同步和团队只读查看。日常写作与商单写作共用参考资料、检索与成稿流程。爆款转写只读原有八个账号已筛选的已完成稿件，点赞数必须为至少 60000 的整数。引用时复制到项目，原始数据保持不变。项目资料独立管理。

## 重建与检查

1. 在保留上一版源文件及换行的环境中，运行 `python prepare.py --base PREVIOUS --out NEXT`。用 `python prepare.py --verify NEXT` 校验完整前端。在干净的暂存目录中沿用原构建配置和依赖，使用独立输出目录构建桌面站点，验证 index.html 与 manifest.json 的记录一致。保持旧资源可访问，最后原子替换入口。
2. 从上一版的 agent.cjs 和受控的 server-release-loader.cjs 运行 `python backend/prepare.py --base INSTALLED --out NEW_BACKEND`，输入路径见 backend/manifest.json。它会重建路由增量、六个运行模块及校验内容的加载器。将新增的 server/lib/assistant*.cjs 模块放到物理模块路径以供 Node 解析，生产叠加目录为 `output/usagi-writing-20261230/server/`。保留加载器和入口文件副本，确认作业队列空闲再由监护进程重载 API，核对健康状态、授权限制与运行模块后再切换网页。
3. `node --test server/lib/assistantStudio.test.cjs` 检查工作区、资料、鉴权与文档读取。沿用已部署的 SQLite、文档解析依赖，以及飞书和企业微信官方客户端命令。外部文档由使用人选择账号并逐一授权。每位使用人的会话隔离，过期后需重新授权。模型服务配置沿用站点。密钥、授权会话、工作库和导入文件均不属于发布包。
4. 需要回退时，先恢复上一版网页入口。确认 API 空闲后恢复加载器并由监护进程重载。保留用户项目库、新旧静态资源和原始素材。增量包不执行批量迁移。

verification.json 汇总了复构校验、浏览器检查、资料核验和原有静态检查结果。浏览器中的项目、任务与文档均为测试示例。流程测试没有使用真实账号扫码或向外部模型发出付费请求。
