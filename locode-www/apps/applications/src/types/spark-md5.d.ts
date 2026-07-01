declare module 'spark-md5' {
  interface SparkMD5ArrayBuffer {
    append(data: ArrayBuffer): SparkMD5ArrayBuffer;
    end(raw?: boolean): string;
  }

  const SparkMD5: {
    ArrayBuffer: {
      new (): SparkMD5ArrayBuffer;
    };
  };

  export default SparkMD5;
}
