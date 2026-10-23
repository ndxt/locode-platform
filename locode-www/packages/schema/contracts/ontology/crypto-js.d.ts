declare module 'crypto-js/md5' {
  /** Existing platform requirement section hashes use hexadecimal MD5 strings. */
  export default function MD5(message: string): { toString(): string };
}
