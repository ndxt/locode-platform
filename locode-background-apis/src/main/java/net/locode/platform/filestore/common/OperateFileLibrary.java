package net.locode.platform.filestore.common;

/**
 * @author zhf
 */
public interface OperateFileLibrary {
    FileLibraryInfo insertFileLibrary(FileLibraryInfo fileLibrary);

    FileLibraryInfo getFileLibrary(String topUnit, String libraryId);

}
