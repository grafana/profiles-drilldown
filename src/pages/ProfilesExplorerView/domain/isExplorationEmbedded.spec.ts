import { SceneObjectBase, SceneObjectState } from '@grafana/scenes';

import { isExplorationEmbedded } from './isExplorationEmbedded';

class Node extends SceneObjectBase<SceneObjectState & { isEmbedded?: boolean; child?: Node }> {}

describe('isExplorationEmbedded', () => {
  it('is false when no ancestor is embedded', () => {
    const child = new Node({});
    const parent = new Node({ child });

    expect(child.parent).toBe(parent);
    expect(isExplorationEmbedded(child)).toBe(false);
  });

  it('is true when an ancestor is the embedded explorer', () => {
    const child = new Node({});
    const parent = new Node({ isEmbedded: true, child });

    expect(child.parent).toBe(parent);
    expect(isExplorationEmbedded(child)).toBe(true);
  });
});
