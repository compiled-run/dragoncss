// SELD-R2: the interaction states (:hover, :active, :focus, :focus-visible).

export type SeldR2Faults = {
  /** The interaction partition loses the last :hover candidate, so a hover rule on it never applies (SELD-R2a). */
  readonly interactionRuleDropped: boolean;
  /** A combination of two or more interaction dimensions resolves as its first non-none dimension alone (SELD-R2 R7). */
  readonly comboStateDropped: boolean;
  /** The web output's :hover conditions are not wrapped in @media (hover: hover), so a tap leaves a hover style (SELD-R2 R3). */
  readonly webHoverUngated: boolean;
  /** An interaction rule in a case with a paint fact the hit test does not model is not refused on native (SELD-R2 R13). */
  readonly hitUnmodelledNotRefused: boolean;
  /** An interaction state's checks skip the ancestors of what it changes, as if a box's checks read only itself and its descendants (SELD-R2a). */
  readonly stateRegionAncestorsDropped: boolean;
  /** An interaction state's checks skip the text fields, absolute boxes and top-layer trees whose checks read beyond a box's ancestors and descendants (SELD-R2a). */
  readonly stateRegionReadsIgnored: boolean;
  /** An interaction state's checks skip a box whose ::marker, options, hidden placeholder or refused ::before/::after alone differ from its case's (SELD-R2a). */
  readonly stateRegionSideTablesIgnored: boolean;
  /** An interaction state reuses its case's cascade of an element without matching the rules that test an interaction pseudo-class again (SELD-R2a). */
  readonly stateCascadeInteractiveIgnored: boolean;
  /** An interaction state reuses its case's cascade and props of an element though its parent's props or custom properties differ (SELD-R2a). */
  readonly stateCascadeParentIgnored: boolean;
  /** An interaction state's checks leave a subtree outside its region without looking in it for the fields and absolute boxes that read beyond it (SELD-R2a). */
  readonly stateWalkReadersSkipped: boolean;
  /** An interaction state's key among its case's states leaves out the last element it resolves differently from the case (SELD-R2 R5). */
  readonly interactionKeyLastDropped: boolean;
};

export const SELD_R2_FAULTS: SeldR2Faults = { interactionRuleDropped: false, comboStateDropped: false, webHoverUngated: false, hitUnmodelledNotRefused: false, stateRegionAncestorsDropped: false, stateRegionReadsIgnored: false, stateRegionSideTablesIgnored: false, stateCascadeInteractiveIgnored: false, stateCascadeParentIgnored: false, interactionKeyLastDropped: false, stateWalkReadersSkipped: false };
