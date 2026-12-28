// oxlint-disable unicorn/require-module-specifiers
declare global {
  namespace StorageType {
    interface Local {
      /** The i18n language selected by the admin app. */
      lang: I18n.LangType;
      /** The last login user id, used to reset cached tabs after account changes. */
      lastLoginUserId: string;
    }
  }
}

export {};
