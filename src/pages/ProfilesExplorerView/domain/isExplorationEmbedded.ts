import { SceneObject } from '@grafana/scenes';

/** True when this object sits inside an embedded Profiles Drilldown scene. */
export function isExplorationEmbedded(scene: SceneObject): boolean {
  let current: SceneObject | undefined = scene;

  while (current) {
    if ((current.state as { isEmbedded?: boolean }).isEmbedded) {
      return true;
    }
    current = current.parent;
  }

  return false;
}
