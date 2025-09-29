#!/usr/bin/env python3
# -*- coding: utf-8 -*-

import os
import glob
from pathlib import Path

def merge_script_files():
    """
    合并所有 *-script.md 文件到 ai-node-description.md
    确保中文编码正确
    """

    # 设置路径
    base_dir = Path("document/dde/com-spec-4-ai-old")
    output_file = base_dir / "ai-node-description.md"

    # 查找所有 *-script.md 文件
    script_files = []
    for pattern in ["**/*-script.md"]:
        script_files.extend(glob.glob(str(base_dir / pattern), recursive=True))

    # 按路径排序，确保一致的顺序
    script_files.sort()

    print(f"找到 {len(script_files)} 个 script 文件")

    # 按目录分类
    categories = {
        "api-info": "API 信息配置",
        "内部逻辑": "内部逻辑 (Internal Logic)",
        "数据与服务": "数据与服务 (Data & Services)",
        "平台数据与服务": "平台数据与服务 (Platform Data & Services)",
        "工作流引擎": "工作流引擎 (Workflow Engine)",
        "文件操作": "文件操作 (File Operations)"
    }

    # 分类文件
    categorized_files = {cat: [] for cat in categories.keys()}

    for file_path in script_files:
        path_obj = Path(file_path)
        parent_name = path_obj.parent.name

        if parent_name in categories:
            categorized_files[parent_name].append(file_path)
        elif path_obj.name == "api-info-script.md":
            categorized_files["api-info"].append(file_path)
        else:
            # 默认归类到内部逻辑
            categorized_files["内部逻辑"].append(file_path)

    # 开始写入合并文件
    try:
        with open(output_file, 'w', encoding='utf-8') as outf:
            # 写入文档头部
            outf.write("# AI Node JavaScript Function Documentation\n\n")
            outf.write("本文档提供低代码平台所有 AI 节点的 JavaScript 函数完整文档。这些函数按功能分类组织，提供数据处理、服务集成、工作流管理和文件操作等能力。\n\n")

            # 写入目录
            outf.write("## 目录\n\n")
            for key, title in categories.items():
                if categorized_files[key]:  # 只显示有文件的分类
                    anchor = title.lower().replace(' ', '-').replace('(', '').replace(')', '').replace('&', '')
                    outf.write(f"- [{title}](#{anchor})\n")
            outf.write("\n---\n\n")

            # 按分类写入内容
            for key, title in categories.items():
                files = categorized_files[key]
                if not files:
                    continue

                outf.write(f"## {title}\n\n")

                for file_path in sorted(files):
                    try:
                        with open(file_path, 'r', encoding='utf-8') as inf:
                            content = inf.read().strip()

                        if content:
                            # 提取函数名作为标题
                            file_name = Path(file_path).stem.replace('-script', '')
                            outf.write(f"### {file_name}\n\n")
                            outf.write(content)
                            outf.write("\n\n")

                    except Exception as e:
                        print(f"读取文件错误 {file_path}: {e}")
                        continue

                outf.write("---\n\n")

            # 写入文档尾部
            outf.write("## 使用说明\n\n")
            outf.write("### 参数说明\n")
            outf.write("- **必填参数**: 标记 `*` 的参数为必填参数\n")
            outf.write("- **数据源**: 统一使用数据集名称引用\n")
            outf.write("- **表达式**: 支持 JavaScript 表达式和数据路径引用\n")
            outf.write("- **编码**: 默认使用 UTF-8 编码\n\n")

            outf.write("### 数据类型\n")
            outf.write("- **string**: 字符串类型\n")
            outf.write("- **number**: 数字类型\n")
            outf.write("- **boolean**: 布尔类型\n")
            outf.write("- **object**: 对象类型\n")
            outf.write("- **array**: 数组类型\n\n")

            outf.write("### 错误处理\n")
            outf.write("- 使用 `exceptionAsError` 参数控制异常处理\n")
            outf.write("- 函数执行失败时返回错误信息\n")
            outf.write("- 建议在生产环境中启用错误处理\n\n")

            outf.write("---\n\n")
            outf.write("*此文档由低代码平台自动生成，包含所有可用的 JavaScript API 函数。*\n")

        print(f"成功创建合并文件: {output_file}")
        print(f"文件大小: {os.path.getsize(output_file)} 字节")

        # 显示统计信息
        total_functions = sum(len(files) for files in categorized_files.values())
        print(f"统计信息:")
        print(f"   - 总函数数量: {total_functions}")
        for key, title in categories.items():
            count = len(categorized_files[key])
            if count > 0:
                print(f"   - {title}: {count} 个函数")

    except Exception as e:
        print(f"创建文件失败: {e}")
        return False

    return True

if __name__ == "__main__":
    print("开始合并 script 文件...")
    success = merge_script_files()
    if success:
        print("合并完成！")
    else:
        print("合并失败！")