#!/usr/bin/env python3
# -*- coding: utf-8 -*-

import json
import os
import re
from pathlib import Path
from difflib import SequenceMatcher

def load_json_data():
    """Load the JSON data"""
    with open('document/dde/docs-from-dde/doc.json', 'r', encoding='utf-8') as f:
        return json.load(f)

def get_md_files():
    """Get all MD files (excluding -script.md)"""
    md_files = []
    base_path = Path('document/dde/com-spec-4-ai-old')
    for md_file in base_path.rglob('*.md'):
        if not str(md_file).endswith('-script.md'):
            relative_path = md_file.relative_to(base_path)
            md_files.append({
                'full_path': str(md_file),
                'relative_path': str(relative_path),
                'filename': md_file.stem,
                'directory': str(relative_path.parent) if relative_path.parent != Path('.') else ''
            })
    return md_files

def create_mapping_rules():
    """Define mapping rules for translation and matching"""
    translation_map = {
        # Direct translations
        'API组件使用说明': 'api-info',
        'API 属性说明': 'api-info',
        '表达式语法': 'builtIn',
        'session数据内容': 'session',
        '数据模型与数据引用': 'metadata',
        '参数驱动SQL语句': 'sqlS',
        '数据范围权限': 'metadata',
        '数据与服务': 'database',
        '元数据查询': 'metadataQuery',
        '元数据更新': 'metadataUpdate',
        '读取关系数据库': 'database',
        '写入关系数据库': 'persistence',
        '执行SQL': 'sqlS',
        '提交事务': 'commitTransaction',
        '读取Es': 'esQuery',
        '写入Es': 'esWrite',
        '获取kafka消息': 'kafkaXF',
        '推送kafka消息': 'kafkaSCZ',
        'Redis读取': 'redisRead',
        'Redis写入': 'redisWrite',
        '第三方调用': 'http',
        '内部逻辑': 'builtIn',
        '字段映射': 'map',
        '数据过滤': 'filter',
        '添加派生字段': 'append',
        '校验': 'check',
        '交集': 'intersect',
        '差集': 'minus',
        '排序': 'sort',
        '数据对比': 'compareSource',
        '统计': 'stat',
        '跨行计算': 'analyse',
        '赋值': 'assignment',
        '创建对象': 'defineJsonData',
        '交叉制表': 'cross',
        '左右连接': 'join',
        '上下合并': 'union',
        '编写JS代码': 'js',
        '树形排序': 'sortAsTree',
        '创建树形对象': 'toTree',
        '加密': 'encrypt',
        '解密': 'decipher',
        '脱敏': 'desensitize',
        '控制操作': 'builtIn',
        '分支': 'builtIn',
        '连线': 'builtIn',
        '循环': 'builtIn',
        '跳出循环': 'builtIn',
        '结束循环': 'builtIn',
        '模块调度': 'optflow',
        '清除数据': 'clear',
        '返回结果': 'builtIn',
        '文件操作': 'fileUpload',
        '文件上传': 'fileUpload',
        '文件下载': 'fileDownload',
        'ftp 上传': 'ftpUpload',
        'ftp 下载': 'ftpDownload',
        '读取json文件': 'json',
        '生成json文件': 'generateJson',
        '读取csv文件': 'csv',
        '生成csv文件': 'generateCsv',
        '读取excel文件': 'excel',
        '生成excel文件': 'generateExcel',
        'sqlite导入': 'sqliteIn',
        'sqlite导出': 'sqliteOut',
        '生成格式文书': 'SSD',
        '生成二维码': 'qrCode',
        '文档转pdf': 'docToPdf',
        '添加水印': 'waterMark',
        '平台数据与服务': 'session',
        '序列号生成': 'msgRegister',
        '获取机构': 'unit',
        '获取用户': 'user',
        '数据字典': 'dictionary',
        '消息发送': 'msgSend',
        '记录日志': 'logWrite',
        '查询日志': 'logRead',
        '工作流组件': 'createWorkflow',
        '创建工作流': 'createWorkflow',
        '提交工作流': 'submitWorkflow',
        '删除工作流': 'deleteWorkflow',
        '流程运行管理': 'managerWorkflow',
        '流程待办获取': 'userTaskWorkflow',
        '获取流程节点': 'instNodesWorkFlow',
        '未归类和拓展组件': 'builtIn',
        '阅读OFD': 'ofd',
        '转换OFD': 'ofd',
        'kafka订阅消息': 'kafkaXF',
        'kafka推送消息': 'kafkaSCZ'
    }

    return translation_map

def similarity_score(s1, s2):
    """Calculate similarity score between two strings"""
    return SequenceMatcher(None, s1.lower(), s2.lower()).ratio()

def find_best_match(json_key, md_files, translation_map):
    """Find the best matching MD file for a JSON key"""
    # First check direct translation
    if json_key in translation_map:
        target_filename = translation_map[json_key]
        for md_file in md_files:
            if md_file['filename'] == target_filename:
                return md_file, 'direct_translation', 1.0

    # Then try similarity matching
    best_match = None
    best_score = 0
    match_method = 'similarity'

    for md_file in md_files:
        # Check filename similarity
        score = similarity_score(json_key, md_file['filename'])
        if score > best_score:
            best_score = score
            best_match = md_file

    # Only return if similarity is above threshold
    if best_score > 0.3:
        return best_match, match_method, best_score

    return None, 'no_match', 0

def create_matches():
    """Create matches between JSON keys and MD files"""
    json_data = load_json_data()
    md_files = get_md_files()
    translation_map = create_mapping_rules()

    matches = []
    unmatched = []

    for json_key in json_data.keys():
        content = json_data[json_key]
        match, method, score = find_best_match(json_key, md_files, translation_map)

        if match:
            matches.append({
                'json_key': json_key,
                'content': content,
                'md_file': match,
                'method': method,
                'score': score
            })
        else:
            unmatched.append({
                'json_key': json_key,
                'content': content
            })

    return matches, unmatched

def main():
    matches, unmatched = create_matches()

    print(f"Total JSON entries: {len(load_json_data())}")
    print(f"Matched: {len(matches)}")
    print(f"Unmatched: {len(unmatched)}")
    print()

    print("=== MATCHES ===")
    for match in matches:
        print(f"'{match['json_key']}' -> {match['md_file']['filename']} ({match['method']}, {match['score']:.2f})")

    print("\n=== UNMATCHED ===")
    for item in unmatched:
        print(f"'{item['json_key']}'")

    return matches, unmatched

if __name__ == "__main__":
    matches, unmatched = main()