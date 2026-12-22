import { launcherConfig } from '../../../launcher.config';

/** Our own title bar: drag it to move the window. Windows draws the buttons on the right. */
export function TitleBar() {
  return <div className="titlebar">{launcherConfig.serverName}</div>;
}
