import { sceneGraph, SceneObject } from '@grafana/scenes';

export function getSceneVariableValue(sceneObject: SceneObject, variableName: string): string {
  const value = sceneGraph.lookupVariable(variableName, sceneObject)?.getValue();
  return value === 'undefined' || value === undefined ? '' : (value as string);
}
