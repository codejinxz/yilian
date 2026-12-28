// oxlint-disable unicorn/require-module-specifiers
declare global {
  namespace StorageType {
    interface Local {
      /** 管理端当前选择的界面语言。 */
      lang: I18n.LangType;
      /** 登出时写入的用户 id，目前只保存在本地，未参与其他逻辑。 */
      lastLoginUserId: string;
    }
  }
}

export {};
