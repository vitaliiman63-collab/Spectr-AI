declare module 'jpeg-js' {
  const jpeg: {
    decode: (data: Uint8Array, opts?: any) => { width: number; height: number; data: Uint8Array };
    encode: (image: { data: Uint8Array; width: number; height: number }, opts?: any) => { data: Uint8Array };
  };
  export default jpeg;
}
