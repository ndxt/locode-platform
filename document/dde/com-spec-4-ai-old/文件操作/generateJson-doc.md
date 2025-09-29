## 功能描述 将数据集转换为文件类型的数据集，数据集中的数据生成json放到文件类型的数据集的fileContent属性中。 ## **参数描述** 1，数据来源，需要转换的数据集。 2，指定文件名称，生成的文件类型数据集中的fileName属性值。 ## **返回结果** 文件型的数据集，它是一个包含以下属性的数据（JSONObject或者Map）： ```json
{
    fileName："文件名",
    fileSize: "文件大小，数字"，
    fileContent: "文件内容，可以是byte[], inputStream, 字符串等类型"
}
```