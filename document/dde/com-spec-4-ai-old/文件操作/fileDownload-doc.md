## 功能描述 根据文件ID从文件服务器上下载文件。DDE中有一个特殊的数据集模式，文件类型，它是一个包含以下属性的数据（JSONObject或者Map）： ```json
{
    fileName："文件名",
    fileSize: "文件大小，数字"，
    fileContent: "文件内容，可以是byte[], inputStream, 字符串等类型"
}
``` ## 参数说明 1，数据来源：文件ID所在的数据集。 2，文件ID：可以是常量也可以是上面数据来源中属性名。 3，重命名：给文件重新命名，可以是常量也可以是上面数据来源中属性名。 ## **返回结果** 返回一个含有fileName、fileSize和fileContent属性的数据集。