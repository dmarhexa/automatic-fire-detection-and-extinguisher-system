// Bundel minimal three.js untuk Maket 3D. Hanya kelas yang dipakai maket-gl.js.
import {
  WebGLRenderer, Scene, PerspectiveCamera, Color, Vector2, Vector3, Box3, Raycaster,
  HemisphereLight, DirectionalLight, AmbientLight, PointLight, PMREMGenerator,
  Mesh, Group, Object3D, Sprite, SpriteMaterial, CanvasTexture, SRGBColorSpace, ACESFilmicToneMapping,
  PCFShadowMap, MathUtils, AdditiveBlending, NormalBlending, SphereGeometry, RingGeometry, MeshBasicMaterial,
  MeshStandardMaterial, BufferGeometry, Float32BufferAttribute, Points, PointsMaterial, DoubleSide, FrontSide, LinearSRGBColorSpace,
  CatmullRomCurve3, Fog, PlaneGeometry
} from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

window.SFDTHREE = {
  WebGLRenderer, Scene, PerspectiveCamera, Color, Vector2, Vector3, Box3, Raycaster,
  HemisphereLight, DirectionalLight, AmbientLight, PointLight, PMREMGenerator,
  Mesh, Group, Object3D, Sprite, SpriteMaterial, CanvasTexture, SRGBColorSpace, ACESFilmicToneMapping,
  PCFShadowMap, MathUtils, AdditiveBlending, NormalBlending, SphereGeometry, RingGeometry, MeshBasicMaterial,
  MeshStandardMaterial, BufferGeometry, Float32BufferAttribute, Points, PointsMaterial, DoubleSide, FrontSide, LinearSRGBColorSpace,
  CatmullRomCurve3, Fog, PlaneGeometry, GLTFLoader, RoomEnvironment
};
