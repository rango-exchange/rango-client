export interface Environments {
  manifest: {
    appUrl: string;
    email: string;
    /** Shown in Trezor Suite's permission prompt. */
    appName: string;
    /** Icon URL shown next to `appName`, in a 64px circle. */
    appIcon?: string;
  };
}
