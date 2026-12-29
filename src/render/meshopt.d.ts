declare module 'three/examples/jsm/libs/meshopt_simplifier.module.js' {
  export type SimplifyFlag =
    | 'LockBorder'
    | 'Sparse'
    | 'ErrorAbsolute'
    | 'Prune'
    | 'Regularize'
    | 'Permissive'
    | 'RegularizeLight';

  export const MeshoptSimplifier: {
    ready: Promise<void>;
    simplify(
      indices: Uint32Array,
      vertexPositions: Float32Array,
      vertexPositionsStride: number,
      targetIndexCount: number,
      targetError: number,
      flags?: SimplifyFlag[],
    ): [Uint32Array, number];
    simplifyWithAttributes(
      indices: Uint32Array,
      vertexPositions: Float32Array,
      vertexPositionsStride: number,
      vertexAttributes: Float32Array,
      vertexAttributesStride: number,
      attributeWeights: number[],
      vertexLock: Uint8Array | null,
      targetIndexCount: number,
      targetError: number,
      flags?: SimplifyFlag[],
    ): [Uint32Array, number];
    getScale(vertexPositions: Float32Array, vertexPositionsStride: number): number;
  };
}
