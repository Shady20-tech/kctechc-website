-- Accept a driver's licence as a KYC identity document.
--
-- The identity requirement already accepts a national ID or a passport. A driver's
-- licence is the third government-issued document the brief's applicants commonly
-- hold, so it is offered both as the declared ID type and as an upload slot. Like
-- `id_front` and `passport`, one front image is enough; no reverse side is needed.

alter type public.kyc_id_type
  add value if not exists 'drivers_license' after 'national_id_card';

alter type public.kyc_document_kind
  add value if not exists 'drivers_license' before 'face_video';

comment on type public.kyc_document_kind is
  'What a stored KYC file is. `id_front`, `passport` and `drivers_license` are the accepted primary identity documents. `face_video` is a manual liveness recording, reviewed by a person; no facial-recognition processing is performed.';
