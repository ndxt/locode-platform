# Mobile Page Inputs

Keep the same page entry contract as JSON desktop pages: business `description`, optional
requirement-backed `aliases`, and `paramsSchema` using ContextValueSchema `kind/description/required`.
Preserve these on PC-to-mobile conversion. Detail keys are required; shared create/edit keys remain
optional. Do not create a mobile-only extProps parameter contract or treat menu visibility as API
permission.

For create/search prefills, initialize existing page state from declared host params once per
opening, then pass state through component props. Preserve the existing Form field/event path and
Flux-style actions. Do not let input components create a parallel business state or reapply defaults
on every render/dictionary response. The desktop batch `artifact_validate` contract audit also
accepts mobile artifacts; actual mobile control/submit behavior requires its runtime verification.
