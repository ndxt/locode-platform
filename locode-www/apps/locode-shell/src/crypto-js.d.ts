declare module 'crypto-js' {
  namespace CryptoJS {
    function SHA256(value: string): lib.WordArray;
    namespace lib {
      interface WordArray {
        words: number[];
        sigBytes: number;
        toString(encoder?: unknown): string;
      }
    }

    namespace enc {
      const Utf8: {
        parse(value: string): lib.WordArray;
      };
      const Base64: unknown;
    }

    namespace AES {
      function encrypt(
        source: lib.WordArray,
        key: lib.WordArray,
        options: {
          iv: lib.WordArray;
          mode: unknown;
          padding: unknown;
        },
      ): {
        ciphertext: {
          toString(encoder?: unknown): string;
        };
      };
    }

    namespace mode {
      const CBC: unknown;
    }

    namespace pad {
      const Pkcs7: unknown;
    }
  }

  const CryptoJS: {
    lib: typeof CryptoJS.lib;
    enc: typeof CryptoJS.enc;
    AES: typeof CryptoJS.AES;
    mode: typeof CryptoJS.mode;
    pad: typeof CryptoJS.pad;
  };

  export default CryptoJS;
}

declare module 'vanta/dist/vanta.halo.min.js' {
  const createHalo: (options: Record<string, unknown>) => {
    destroy: () => void;
    resize?: () => void;
  };
  export default createHalo;
}
