declare module 'crypto-js/sha256' {
  export default function sha256(input: string): { toString(): string };
}
