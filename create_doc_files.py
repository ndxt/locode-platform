#!/usr/bin/env python3
# -*- coding: utf-8 -*-

import json
import os
from pathlib import Path
from match_documents import create_matches

def create_doc_files():
    """Create -doc.md files for all matched entries"""
    matches, unmatched = create_matches()

    created_files = []
    errors = []

    for match in matches:
        try:
            # Get the original MD file info
            original_md = match['md_file']
            content = match['content']
            json_key = match['json_key']

            # Determine the directory for the new file (same as original)
            original_path = Path(original_md['full_path'])
            target_directory = original_path.parent

            # Create the new filename with -doc.md suffix
            new_filename = f"{original_md['filename']}-doc.md"
            target_path = target_directory / new_filename

            # Skip if content is empty
            if not content or content.strip() == "":
                print(f"Skipping '{json_key}' - empty content")
                continue

            # Create the file content
            file_content = content

            # Write the file
            with open(target_path, 'w', encoding='utf-8') as f:
                f.write(file_content)

            created_files.append({
                'json_key': json_key,
                'target_path': str(target_path),
                'original_md': original_md['filename']
            })

            print(f"Created: {target_path}")

        except Exception as e:
            error_msg = f"Error creating file for '{match['json_key']}': {str(e)}"
            errors.append(error_msg)
            print(error_msg)

    return created_files, errors

def main():
    print("Creating -doc.md files...")
    print("=" * 50)

    created_files, errors = create_doc_files()

    print("\n" + "=" * 50)
    print("SUMMARY:")
    print(f"Files created: {len(created_files)}")
    print(f"Errors: {len(errors)}")

    if errors:
        print("\nERRORS:")
        for error in errors:
            print(f"  - {error}")

    print("\nCREATED FILES:")
    by_directory = {}
    for file_info in created_files:
        path = Path(file_info['target_path'])
        directory = str(path.parent.name)
        if directory not in by_directory:
            by_directory[directory] = []
        by_directory[directory].append(file_info)

    for directory in sorted(by_directory.keys()):
        print(f"\n{directory}:")
        for file_info in by_directory[directory]:
            print(f"  - {Path(file_info['target_path']).name} (from {file_info['original_md']})")

    return created_files, errors

if __name__ == "__main__":
    created_files, errors = main()