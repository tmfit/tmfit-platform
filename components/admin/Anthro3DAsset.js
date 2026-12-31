import M from "./Anthro3DAssetM";
import F from "./Anthro3DAssetF";
// Mesh and morphs adapted from MakeHuman CC0 assets:
// https://static.makehumancommunity.org/about/license.html
// Pectoral landmark on the right anterior axillary fold, validated on each posed mesh.
// Triceps is viewed from the patient's right posterior quarter (180 -> 205 degrees).
function refineLandmarks(asset,point){
 return {...asset,markers:{...asset.markers,
  chest_fold_mm:{...asset.markers.chest_fold_mm,point},
  triceps_mm:{...asset.markers.triceps_mm,angle:205}
 }};
}
export const BODY_MODELS={
 M:refineLandmarks(M,[-0.17124,1.36460,0.09046]),
 F:refineLandmarks(F,[-0.16140,1.35285,0.08166])
};
