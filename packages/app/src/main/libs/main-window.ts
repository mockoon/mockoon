import { BrowserWindow, Menu, shell } from 'electron';
import windowState from 'electron-window-state';
import { join as pathJoin } from 'path';
import { argv } from 'process';
import { parseProtocolArgs } from 'src/main/libs/custom-protocol';
import { logError } from 'src/main/libs/logs';
import { createMenu } from 'src/main/libs/menu';
import { getRuntimeArg } from 'src/main/libs/runtime-args';
import { parseAllowedExternalUrl } from 'src/main/libs/security';
import { checkForUpdate } from 'src/main/libs/update';
import { pathToFileURL } from 'url';

declare const IS_DEV: boolean;

// store URL received in open-url event when app is closed (macos only)
let openUrlArgs: string[];
let mainWindow: BrowserWindow;

const showMainWindow = (mainWindowState: ReturnType<typeof windowState>) => {
  mainWindowState.manage(mainWindow);
  // ensure focus, as manage function does not necessarily focus
  mainWindow.show();

  parseProtocolArgs(openUrlArgs || argv, mainWindow);
};

export const saveOpenUrlArgs = (url: string[]) => {
  openUrlArgs = url;
};

export const getMainWindow = () => mainWindow;

export const initMainWindow = () => {
  const enableDevTools = IS_DEV || !!getRuntimeArg('enable-dev-tools');

  const mainWindowState = windowState({
    defaultWidth: 1024,
    defaultHeight: 768
  });

  mainWindow = new BrowserWindow({
    x: mainWindowState.x,
    y: mainWindowState.y,
    minWidth: 1024,
    minHeight: 768,
    resizable: true,
    maximizable: true,
    minimizable: true,
    width: mainWindowState.width,
    height: mainWindowState.height,
    title: 'Mockoon',
    backgroundColor: '#252830',
    icon: pathJoin(
      __dirname,
      process.platform === 'win32'
        ? '../build-res/icon.ico'
        : '../build-res/icon_512x512x32.png'
    ),
    show: false,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      devTools: enableDevTools,
      spellcheck: false,
      preload: pathJoin(__dirname, '/preload.js')
    }
  });

  // maximize before showing the window to avoid a resize event on start (this may break the menu size setting restore)
  if (mainWindowState.isMaximized) {
    mainWindow.maximize();
  }

  if (enableDevTools) {
    mainWindow.webContents.openDevTools();
  }

  // when main page finished loading, show the main window
  mainWindow.webContents.on('dom-ready', () => {
    showMainWindow(mainWindowState);

    checkForUpdate(mainWindow);
  });

  const rendererIndexPath = pathJoin(__dirname, '/renderer/index.html');
  const rendererFileUrl = pathToFileURL(rendererIndexPath).href;

  mainWindow.loadFile(rendererIndexPath);

  mainWindow.webContents.on('will-navigate', (event, navigationUrl) => {
    try {
      const parsed = new URL(navigationUrl);
      parsed.search = '';
      parsed.hash = '';

      if (parsed.protocol !== 'file:' || parsed.href !== rendererFileUrl) {
        event.preventDefault();
        logError(`Blocked renderer navigation to ${navigationUrl}`);
      }
    } catch {
      event.preventDefault();
      logError(`Blocked renderer navigation to invalid URL ${navigationUrl}`);
    }
  });

  // open all links in external browser
  mainWindow.webContents.setWindowOpenHandler((data) => {
    const safeUrl = parseAllowedExternalUrl(data.url);

    if (safeUrl) {
      shell.openExternal(safeUrl.toString());
    } else {
      logError(`Blocked opening unsafe external URL: ${data.url}`);
    }

    return { action: 'deny' };
  });

  Menu.setApplicationMenu(createMenu(mainWindow));

  return mainWindow;
};
