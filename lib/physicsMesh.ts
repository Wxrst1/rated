import { readFile } from 'node:fs/promises';
import { BufferAttribute, BufferGeometry, DoubleSide, Ray, Vector3 } from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import type { Point3 } from './duelVisibility';

export async function loadPhysicsMesh(path: string) {
  const bytes = await readFile(path);
  if (bytes.readUInt32LE(0) !== 0x46546c67 || bytes.readUInt32LE(4) !== 2) {
    throw new Error('Invalid GLB physics geometry');
  }
  const jsonLength = bytes.readUInt32LE(12);
  const document = JSON.parse(bytes.toString('utf8', 20, 20 + jsonLength));
  const binaryOffset = 28 + jsonLength;
  const trees: MeshBVH[] = [];
  const transparent = /glass|chainlink/i;

  for (const node of document.nodes ?? []) {
    const { CollisionGroup, SurfaceProperty, InteractAs } = node.extras ?? {};
    if (String(CollisionGroup).toLowerCase() !== 'default' ||
        transparent.test(String(SurfaceProperty)) || InteractAs?.length) continue;
    for (const primitive of document.meshes[node.mesh]?.primitives ?? []) {
      const positions = document.accessors[primitive.attributes.POSITION];
      const indices = document.accessors[primitive.indices];
      if (positions.type !== 'VEC3' || positions.componentType !== 5126 ||
          ![5123, 5125].includes(indices.componentType) || (primitive.mode ?? 4) !== 4) {
        throw new Error('Unsupported physics mesh accessor');
      }
      const positionView = document.bufferViews[positions.bufferView];
      const indexView = document.bufferViews[indices.bufferView];
      if (positionView.byteStride || indexView.byteStride) throw new Error('Interleaved physics geometry');
      const positionOffset = bytes.byteOffset + binaryOffset + (positionView.byteOffset ?? 0) + (positions.byteOffset ?? 0);
      const indexOffset = bytes.byteOffset + binaryOffset + (indexView.byteOffset ?? 0) + (indices.byteOffset ?? 0);
      const vertices = new Float32Array(bytes.buffer, positionOffset, positions.count * 3);
      const IndexArray = indices.componentType === 5123 ? Uint16Array : Uint32Array;
      const faces = new IndexArray(bytes.buffer, indexOffset, indices.count);
      // The VRF physics export stores Source-space coordinates in the accessors.
      // Its node matrix converts them to glTF axes and metres for display.
      const geometry = new BufferGeometry();
      geometry.setAttribute('position', new BufferAttribute(vertices, 3));
      geometry.setIndex(new BufferAttribute(faces, 1));
      const tree = new MeshBVH(geometry, { indirect: true });
      if (verifyPhysicsSurface(tree, vertices, faces)) trees.push(tree);
    }
  }
  if (!trees.length) throw new Error('No opaque world geometry in physics export');

  const ray = new Ray();
  return (from: Point3, to: Point3) => {
    ray.origin.set(from.x, from.y, from.z);
    ray.direction.set(to.x - from.x, to.y - from.y, to.z - from.z);
    const length = ray.direction.length();
    if (length < 2) return false;
    ray.direction.divideScalar(length);
    return trees.some(tree => tree.raycastFirst(ray, DoubleSide, 1, length - 1) !== null);
  };
}

function verifyPhysicsSurface(tree: MeshBVH, vertices: Float32Array, faces: Uint16Array | Uint32Array) {
  const a = new Vector3();
  const b = new Vector3();
  const c = new Vector3();
  const normal = new Vector3();
  const edge = new Vector3();
  for (let face = 0; face < faces.length; face += 3) {
    a.fromArray(vertices, faces[face] * 3);
    b.fromArray(vertices, faces[face + 1] * 3);
    c.fromArray(vertices, faces[face + 2] * 3);
    normal.subVectors(b, a).cross(edge.subVectors(c, a));
    if (normal.lengthSq() < 0.01) continue;
    normal.normalize();
    const center = a.clone().add(b).add(c).divideScalar(3);
    const probe = new Ray(center.addScaledVector(normal, 2), normal.negate());
    if (!tree.raycastFirst(probe, DoubleSide, 0, 4)) {
      throw new Error('Collision mesh failed its surface intersection check');
    }
    return true;
  }
  return false;
}
