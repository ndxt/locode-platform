# 文件上传、引用、管理重构

> 原始需求。实施后约定的路径、ZIP 行为与大小设置见[现行合同](../Description/contracts.md)，各阶段实测范围见[实施与验证记录](upload-reference-management-refactor.md)。

## 文件的上传

1. 在 FileLibraryManager 这个接口中 添加一个 根据 FileFolderInfo 获取 文件夹 路径 path 的接口，path是  [parentFolder.path/]folderName

2. 在 UploadController 类中 所有的上传文件 返回的JSONObject 中 添加 文件路径参数 path, path 的值为 所在文件夹的path + '/' + 文件名

## 静态文件的引用

在所有 页面设计 和 接口设计 的组件中 上传文件 ，都是上传到 当前项目的 static 文件夹中，可以上传到子文件夹中。

以DDE 接口组件中上传文件为例：

propEntry(
    'templateFile',
    fileProp('模版文件', {
      required: true,
      setter: {
        type: 'file',
        valueKinds: ['filePath', 'fileId', 'variable'],
        accept: '.xlsx,.xls',
        defaultFolderPath: 'templates',
        resourceLabel: 'Excel 模板文件',
        placeholder: '应用ID:templates/模板.xlsx',
      },
      dependsOn: {
        any: [
          { field: 'optType', value: 'template' },
          { field: 'optType', value: 'jxls' },
        ],
      },
    }),
  ),

  所有的应用文件的地方都写成：
  setter: {
        type: 'file',
        valueKinds: ['filePath', 'fileId', 'variable'],
      },

默认 设置 'filePath'，即 'filePath'放在第一个

调用上传文件时， 也是设置filePath 而不是fileId

——————
这个需要修改 文件上传组件 和 组件中 文件类型的衔接方法。

DDE中的组件设置用 filePath属性， 前端获取 文件 用 /file/browse 来获取文件，这个是根据path查看文件的

## 控制台中文件资源管理

在 文件资源 中 添加两个操作
1. 打包下载 ， 将当前目录下所有文件（如果有多个同名文件只下载最新的版本） 打包为zip下载； 需要改造现在的接口，添加也给参数只下载最新的，目前是下载所有的，并且同名的会自动改名，这个需要一下，获取文件id是 按照上传时间倒序排序，有重名的 直接忽略就可以，需要在 接口中添加一个参数来控制下载所有还是最新的
2. 上传文件后 添加一个 批量上传，可以上传一个zip文件（就是上面下载的文件），上传后 将zip文件中的内容 按照目录接口 放在当前目录下，不存在的子目录自动创建， 这个需要在UploadController中添加一个方法

权限控制保存和现有的策略一致
