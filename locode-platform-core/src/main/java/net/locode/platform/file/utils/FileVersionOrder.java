package net.locode.platform.file.utils;

import net.locode.platform.file.po.FileInfo;

import java.util.Comparator;
import java.util.Date;

public final class FileVersionOrder {
    public static final Comparator<FileInfo> LATEST_FIRST = Comparator
            .comparing(FileInfo::getLastUpdateTime, Comparator.nullsLast(Comparator.<Date>reverseOrder()))
            .thenComparing(FileInfo::getFileId, Comparator.nullsLast(Comparator.naturalOrder()));

    private FileVersionOrder() {
    }
}
