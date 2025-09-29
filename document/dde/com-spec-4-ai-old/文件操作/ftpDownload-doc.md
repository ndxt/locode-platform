## 功能描述 从ftp服务器上下载文件。DDE中有一个特殊的数据集模式，文件类型，它是一个包含以下属性的数据（JSONObject或者Map）： ```json
{
    fileName："文件名",
    fileSize: "文件大小，数字"，
    fileContent: "文件内容，可以是byte[], inputStream, 字符串等类型"
}
``` ## 参数说明 1，文件服务，这个需要在资源管理器中维护并授权给应用。 2，文件所在路径：文件在ftp服务器上的路径，如果是更目录可以为空。路径可以是常量也可以是bizModel中的属性。 2，下载文件名：ftp服务器上的文件名，不包括路径，可以是常量也可以是bizModel中的属性。 ## **返回结果** 返回一个含有fileName、fileSize和fileContent属性的数据集。