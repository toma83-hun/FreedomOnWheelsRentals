/** Error whose message is safe to show to the admin. Recognised by adminAction via its name. */
export class AdminInputErrorLike extends Error { name = "AdminInputError"; }
