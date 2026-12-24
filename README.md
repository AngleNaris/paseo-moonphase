# 月相仪 · Moonphase

在 Paseo 里回到一个搁置数周的项目时，打开月相仪，就能看到上次交付了什么、卡在哪里，以及计划中还有哪些事。

Moonphase gives each project you follow in Paseo a searchable timeline and a plan. [English overview](OVERVIEW.md) · [中文介绍](OVERVIEW.zh-CN.md) · [更新记录](CHANGELOG.md)

![月相仪深色界面，项目列表、时间线与计划并排显示，使用示例数据](docs/preview/overview.png)

## 安装与更新

使用 Paseo 0.21.5 或更高版本。在目标主机启用插件后，运行以下命令从 GitHub 安装。

```sh
paseo plugin install https://github.com/AngleNaris/paseo-moonphase.git
```

以后运行 `paseo plugin update paseo-moonphase` 更新 Git 安装。使用多台主机时，每台主机单独安装，项目选择和历史也各自保存。

搭配繁界 0.4.2 或更高版本时，请在每台工作区主机上使用月相仪 0.3.2 或更高版本，开启工作区角标并跟踪项目。繁界只读取角标展示内容，月相仪仍可独立使用。

## 第一次打开

1. 在 Paseo 侧栏打开「月相仪」，点「管理项目」。按名称或路径搜索，勾选项目后点「保存选择」。
2. 在「进行中」或「已完成」里选一个项目。默认最近更新的排在前面，也可按进度、名称排序，点箭头切换方向。
3. 在时间线中查找记录，展开带箭头的摘要查看详情。每次显示 50 条，可继续查看更早的记录。窄屏点左上角箭头回到列表。

**从旧版升级**时，没有跟踪选择的项目会出现在候选列表。重新勾选就能看到原有记录。取消跟踪会暂停自动采集并隐藏工作区角标，历史仍保留。

![浅色界面中的已完成项目与时间线，使用示例数据](docs/preview/completed.png)

## 进度从哪里来

月相仪读取已选项目的会话进展、助手记录、本地 Git 历史和 Starcode 任务清单。百分比来自明确记录的进度或计划完成项占比。缺少依据时留空，提交次数不会折算为完成度。已暂停或遇到阻碍的项目仍留在「进行中」。

助手可以调用 `moonphase_get_progress(includeCandidates=true)` 查找候选，再用 `moonphase_upsert_project` 指定 `name`、`projectId` 和 `tracked`。单独写入进展不会开启跟踪。同名项目请使用项目编号。

在同一仓库里分别跟踪父项目和子目录时，工作区按最长目录边界匹配。子目录里记录进展、里程碑时，即使误传父项目编号，也会记入子项目。跨项目助手在父项目摘要或计划中提到独立子项目时，请用子项目编号记录其工作。确属父项目的联合计划，可同时指定父项目编号和准确根路径。

Git 扫描按已跟踪的目录分开统计。仅修改子目录的提交只进子项目，跨目录提交会出现在各自受影响的项目中，仓库标签留在仓库根项目。Windows 上的 WSL 网络路径使用对应发行版的 Git 只读查询。

主机默认将数据保存在 `~/.paseo/plugin-data/paseo-moonphase/moonphase-store.json`。自定义 `PASEO_HOME` 时以该目录为准。记录可能包含项目路径、提交摘要和会话内容。请妥善保管备份，避免将真实账本或截图提交到公共仓库。

## 本地开发

推荐 Node.js 24。浏览器测试使用 Playwright Chromium 或 Windows 上的 Chrome，其他安装位置可通过 `KFL_CHROMIUM` 指定浏览器可执行文件。

```sh
npm ci
npm run typecheck
npm run build
node --test --test-concurrency=1 tests/*.test.mjs
```

构建检查会在没有项目依赖目录的临时副本中编译客户端和服务端。要用本地源码开发，可在仓库根目录执行 `paseo plugin install .`，改动后执行 `paseo plugin reload paseo-moonphase`。

独立工具可用 `node bin/moonphase-cli.mjs help` 查看命令，或以 `node bin/moonphase-mcp.mjs` 启动 stdio MCP。测试时用 `MOONPHASE_STORE_PATH` 指定独立账本。

[MIT License](LICENSE)
