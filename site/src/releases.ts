import { version as siteVersion } from "../package.json";

export { siteVersion };

// Advance this after the Release and its installer assets are public.
export const publicReleaseVersion = "0.2.0";
export const releasesUrl = "https://github.com/bells/mclip/releases";
export const publicReleaseUrl = `${releasesUrl}/tag/v${publicReleaseVersion}`;
export const isSiteVersionPublished = siteVersion === publicReleaseVersion;

const desktopArtifactName = publicReleaseVersion.startsWith("0.") ? "mclip" : "MClip";
export const macAppBundle = `${desktopArtifactName}.app`;
const assetBase = `${releasesUrl}/download/v${publicReleaseVersion}/${desktopArtifactName}_${publicReleaseVersion}`;
export const desktopDownloads = {
  macDmg: `${assetBase}_aarch64.dmg`,
  windowsExe: `${assetBase}_x64-setup.exe`,
  windowsMsi: `${assetBase}_x64_en-US.msi`,
  linuxDeb: `${assetBase}_amd64.deb`,
  linuxAppImage: `${assetBase}_amd64.AppImage`,
};
