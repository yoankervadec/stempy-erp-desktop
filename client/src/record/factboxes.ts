import type { MetaResource } from '../api/types'

/** Whether a record of this resource may show FactBoxes: the modal makes room for them. */
export function hasFactBoxes(resource: MetaResource): boolean {
  return (resource.layout.factboxes ?? []).length > 0
}
