// =====================================================================
// EVERY FACEBOOK FORM DETAIL LIVES IN THIS FILE.
// When Facebook changes the create vehicle listing form, fix it here only.
//
// Fields are found by the words a person sees on the form (labels) and by
// aria attributes, never by Facebook's generated class names.
//
// Each field:
//   key     which vehicle value to use: year, make, model, trim, mileage,
//           price, bodyStyle, extColor, intColor, transmission, fuel,
//           conditionRating, newOrUsed, description
//   fixed   use this exact value instead of a vehicle value (optional)
//   labels  visible label text or aria-label, any of these matches
//   type    text      a box you type in
//           textarea  a large box you type in
//           select    a dropdown: we open it and pick the matching option
//   aliases optional: inventory value -> Facebook option text,
//           for example { "gas": "Gasoline" }
// =====================================================================
(function (root) {
  root.MA_FB = {
    // Stays false until the field list below is mapped from a real capture of
    // the page. While false, the Fill button explains instead of guessing.
    verified: false,

    // The page the Fill button works on. Confirm against the page capture.
    pageMatch: /^https:\/\/(www|web)\.facebook\.com\/marketplace\/create\/vehicle/i,

    // The extension refuses to click anything with one of these names.
    forbiddenButtons: /^(next|publish|post|submit|save draft|list item|update|continue|done)$/i,

    // The photo upload box. Matched by aria-label or by an image file input.
    photoInput: { labels: [], acceptContains: 'image' },

    // Filled in from the page capture in stage 4.
    fields: []
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
