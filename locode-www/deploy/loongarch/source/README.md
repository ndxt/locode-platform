# 国产实验环境源码回放记录

基线为 replay-manifest.json 中的 baseCommit。先应用 baseline-tracked.patch，再将 baseline/ 中11份源码按相对路径放入新 worktree，最后应用 code-adaptation.patch。不得直接向当前开发分支应用本补丁。

补丁仅保留51个运行源码、测试和部署脚本，排除了86份文档/截图及其二进制补丁。已在独立工作区验证初始源码树等于 exactDeliveryTree，代码补丁应用后，四个运行代码目录与原 adaptedSourceTree 的差异为空。replayedCodeTree 不包括历史文档，因此不等同于原完整树。

这是实验发行的源码归档，不会自动让当前主分支获得国产兼容实现。已有程序包、上游原生库、试用许可、CA、真实配置及私密材料不在本目录。历史实机结论见 operations 的20261022验证报告，本次仅重新验证源码回放和脚本语法，不冒充再次进行实机验收。
