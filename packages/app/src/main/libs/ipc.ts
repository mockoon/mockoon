import { Environment, Environments } from '@mockoon/commons';
import { mimeTypeLookup } from '@mockoon/commons-server';
import { createHash } from 'crypto';
import {
  BrowserWindow,
  clipboard,
  dialog,
  ipcMain,
  IpcMainEvent,
  IpcMainInvokeEvent,
  shell
} from 'electron';
import { getDataPath } from 'electron-json-storage';
import { promises as fsPromises } from 'fs';
import {
  format as pathFormat,
  join as pathJoin,
  parse as pathParse,
  resolve as pathResolve
} from 'path';
import {
  IPCMainHandlerChannels,
  IPCMainListenerChannels
} from 'src/main/constants/ipc.constants';
import { logError, logInfo } from 'src/main/libs/logs';
import { updateMenuState } from 'src/main/libs/menu';
import { showFolderInExplorer } from 'src/main/libs/paths';
import {
  createFileDialogApprovalStore,
  isNetworkOrUriPath,
  isValidIPCSender,
  resolveOpenFileTarget
} from 'src/main/libs/security';
import { ServerInstance } from 'src/main/libs/server-management';
import {
  getSettings,
  loadSettings,
  saveSettings
} from 'src/main/libs/settings';
import { readJSONData, writeJSONData } from 'src/main/libs/storage';
import { applyUpdate } from 'src/main/libs/update';
import {
  unwatchAllEnvironmentFiles,
  unwatchEnvironmentFile,
  watchEnvironmentFile
} from 'src/main/libs/watch-file';
import {
  handleZoomIn,
  handleZoomOut,
  handleZoomReset
} from 'src/main/libs/zoom';
import { MenuStateUpdatePayload } from 'src/shared/models/ipc.model';
import {
  EnvironmentDescriptor,
  Settings
} from 'src/shared/models/settings.model';
import { startAuthCallbackServer } from './auth';

/**
 * Returns the user data path or the last saved saved/opened directory
 *
 * @returns
 */
const getDialogDefaultPath = () => {
  const settings = getSettings();

  if (settings.dialogWorkingDir) {
    return settings.dialogWorkingDir;
  }

  return getDataPath();
};

/**
 * Build a full file path by combining an environment path to which a file is relatively located and a file path
 *
 * @param filePath
 * @param relativeToFile
 * @returns
 */
const buildFilePath = (filePath: string, relativeToFile: string): string => {
  let relativeDir = '';

  // if a relative path (mostly a path to an env data file) is provided, extract the directory
  if (relativeToFile) {
    relativeDir = pathParse(relativeToFile).dir;
  }

  return pathResolve(relativeDir, filePath);
};

const fileDialogApprovals = createFileDialogApprovalStore();

export const initIPCListeners = (mainWindow: BrowserWindow) => {
  const registerListener = (
    channel: string,
    listener: (event: IpcMainEvent, ...args: any[]) => void | Promise<void>
  ) => {
    ipcMain.on(channel, (event, ...args: any[]) => {
      if (!isValidIPCSender(event, mainWindow)) {
        logError(`Rejected IPC message on channel ${channel}: invalid sender`);

        return;
      }

      return listener(event, ...args);
    });
  };

  const registerHandler = (
    channel: string,
    handler: (event: IpcMainInvokeEvent, ...args: any[]) => any
  ) => {
    ipcMain.handle(channel, async (event, ...args: any[]) => {
      if (!isValidIPCSender(event, mainWindow)) {
        throw new Error(
          `Rejected IPC invocation on channel ${channel}: invalid sender`
        );
      }

      return await handler(event, ...args);
    });
  };

  // Quit requested by renderer (when waiting for save to finish)
  registerListener('APP_QUIT', () => {
    // destroy the window otherwise app.quit() will trigger beforeunload again. Also there is no app.quit for macos
    mainWindow.destroy();
  });

  registerListener('APP_HIDE_WINDOW', () => {
    mainWindow.hide();
  });

  registerListener(
    'APP_UPDATE_MENU_STATE',
    (event, state: MenuStateUpdatePayload) => {
      updateMenuState(state);
    }
  );

  registerListener('APP_LOGS', (event, data) => {
    if (data.type === 'info') {
      logInfo(data.message, data.payload);
    } else if (data.type === 'error') {
      logError(data.message, data.payload);
    }
  });

  registerListener('APP_SHOW_FILE', (event, filePath, relativeToFile) => {
    if (
      isNetworkOrUriPath(filePath) ||
      (relativeToFile && isNetworkOrUriPath(relativeToFile))
    ) {
      logError('Rejected unsafe path in APP_SHOW_FILE');

      return;
    }

    const builtPath = buildFilePath(filePath, relativeToFile);

    if (isNetworkOrUriPath(builtPath)) {
      logError('Rejected resolved network path in APP_SHOW_FILE');

      return;
    }

    shell.showItemInFolder(builtPath);
  });

  registerListener('APP_SHOW_FOLDER', (event, name) => {
    showFolderInExplorer(name);
  });

  registerListener('APP_AUTH', (event, loginURL?: string) => {
    startAuthCallbackServer(loginURL);
  });

  registerListener('APP_WRITE_CLIPBOARD', async (event, data) => {
    clipboard.writeText(data, 'clipboard');
  });

  registerListener(
    'APP_UPDATE_ENVIRONMENTS',
    (event, environments: Environments) => {
      ServerInstance.updateEnvironments(environments);
    }
  );

  registerListener(
    'APP_UPDATE_DISABLED_ROUTES',
    (event, disabledRoutes: Record<string, string[]>) => {
      ServerInstance.updateDisabledRoutes(disabledRoutes);
    }
  );

  registerListener('APP_APPLY_UPDATE', () => {
    applyUpdate();
  });

  registerListener('APP_ZOOM', (event, action: 'IN' | 'OUT' | 'RESET') => {
    if (action === 'IN') {
      handleZoomIn(mainWindow);
    } else if (action === 'OUT') {
      handleZoomOut(mainWindow);
    } else if (action === 'RESET') {
      handleZoomReset(mainWindow);
    }
  });

  registerHandler(
    'APP_UNWATCH_FILE',
    async (event, uuid) => await unwatchEnvironmentFile(uuid)
  );

  registerHandler(
    'APP_UNWATCH_ALL_FILE',
    async () => await unwatchAllEnvironmentFiles()
  );

  registerHandler('APP_GET_OS', () => process.platform);

  registerHandler(
    'APP_READ_ENVIRONMENT_DATA',
    async (event, path: string) => await readJSONData(path)
  );

  registerHandler(
    'APP_WRITE_ENVIRONMENT_DATA',
    async (
      event,
      data,
      descriptor: EnvironmentDescriptor,
      storagePrettyPrint?: boolean
    ) => {
      if (!descriptor.cloud) {
        // not awaited to keep saves in order, the watcher is removed synchronously
        void unwatchEnvironmentFile(data.uuid);
      }

      await writeJSONData(data, descriptor.path, storagePrettyPrint);

      if (!descriptor.cloud) {
        watchEnvironmentFile(data.uuid, descriptor.path);
      }
    }
  );

  registerHandler('APP_READ_SETTINGS_DATA', async () => await loadSettings());

  registerHandler(
    'APP_WRITE_SETTINGS_DATA',
    async (event, newSettings: Settings, storagePrettyPrint?: boolean) =>
      await saveSettings(newSettings, storagePrettyPrint)
  );

  registerHandler('APP_READ_FILE', async (event, filePath) => {
    if (!fileDialogApprovals.isReadPathApproved(filePath)) {
      throw new Error(
        'Access denied: file path was not selected through an open dialog'
      );
    }

    return await fsPromises.readFile(pathResolve(filePath), 'utf-8');
  });

  registerHandler('APP_WRITE_FILE', async (event, filePath, data) => {
    if (typeof data !== 'string') {
      throw new Error('Invalid file content');
    }

    if (!fileDialogApprovals.isWritePathApproved(filePath)) {
      throw new Error(
        'Access denied: file path was not selected through a save dialog'
      );
    }

    return await fsPromises.writeFile(pathResolve(filePath), data, 'utf-8');
  });

  registerHandler('APP_READ_CLIPBOARD', async () =>
    clipboard.readText('clipboard')
  );

  /**
   * This IPC channel must be mocked when running e2e tests
   */
  registerHandler('APP_SHOW_OPEN_DIALOG', async (event, options) => {
    options.defaultPath = getDialogDefaultPath();

    const result = await dialog.showOpenDialog(mainWindow, options);

    if (!result.canceled && result.filePaths?.length) {
      result.filePaths.forEach((selectedPath) => {
        fileDialogApprovals.approveReadPath(selectedPath);
      });
    }

    return result;
  });

  /**
   * This IPC channel must be mocked when running e2e tests
   */
  registerHandler('APP_SHOW_SAVE_DIALOG', async (event, options) => {
    if (!options.defaultPath) {
      options.defaultPath = getDialogDefaultPath();
    }

    const result = await dialog.showSaveDialog(mainWindow, options);

    if (!result.canceled && result.filePath) {
      const replaceWithJsonExtension = Boolean(
        options?.filters?.some(
          (filter: { extensions?: string[] }) =>
            filter.extensions?.length === 1 && filter.extensions[0] === 'json'
        )
      );

      fileDialogApprovals.approveWritePath(
        result.filePath,
        replaceWithJsonExtension
      );
    }

    return result;
  });

  registerHandler('APP_BUILD_STORAGE_FILEPATH', (event, name: string) =>
    pathJoin(getDataPath(), `${name}.json`)
  );

  registerHandler(
    'APP_GET_BASE_PATH',
    (event, filePath: string) => pathParse(filePath).dir
  );

  registerHandler('APP_REPLACE_FILEPATH_EXTENSION', (event, filePath: string) =>
    pathFormat({ ...pathParse(filePath), base: '', ext: '.json' })
  );

  registerHandler('APP_GET_MIME_TYPE', (event, filePath) =>
    mimeTypeLookup(filePath)
  );

  registerHandler('APP_GET_FILENAME', (event, filePath) => {
    const parsedPath = pathParse(filePath);

    return parsedPath.name;
  });

  registerHandler('APP_GET_HASH', (event, str) =>
    createHash('sha1').update(str, 'utf-8').digest('hex')
  );

  registerHandler(
    'APP_SERVER_GET_PROCESSED_DATABUCKET_VALUE',
    (event, environmentUuid: string, databucketUuid: string) =>
      ServerInstance.getProcessedDatabucketValue(
        environmentUuid,
        databucketUuid
      )
  );

  registerHandler(
    'APP_START_SERVER',
    (event, environment: Environment, environmentPath: string) => {
      new ServerInstance(environment, environmentPath);
    }
  );

  registerHandler('APP_STOP_SERVER', (event, uuid: string) => {
    ServerInstance.stop(uuid);
  });

  registerListener(
    'APP_OPEN_FILE',
    async (event, filePath: string, relativeToFile: string) => {
      try {
        if (
          isNetworkOrUriPath(filePath) ||
          (relativeToFile && isNetworkOrUriPath(relativeToFile))
        ) {
          throw new Error('Rejected network or URI path in APP_OPEN_FILE');
        }

        const target = await resolveOpenFileTarget(
          buildFilePath(filePath, relativeToFile)
        );

        if (target.allowDirectOpen) {
          const result = await shell.openPath(target.path);

          if (result) {
            logError(`Failed to open file in default editor: ${result}`);
          }
        } else {
          shell.showItemInFolder(target.path);
        }
      } catch (error) {
        logError(
          `Blocked opening unsafe file path: ${(error as Error).message}`
        );
      }
    }
  );
};

/**
 * Remove all listeners and handlers on the IPC main.
 * This is mainly used to clear the listener before reactivating a
 * window on macOS
 */
export const clearIPCChannels = () => {
  fileDialogApprovals.clear();
  IPCMainListenerChannels.forEach((listener) => {
    ipcMain.removeAllListeners(listener);
  });
  IPCMainHandlerChannels.forEach((handler) => {
    ipcMain.removeHandler(handler);
  });
};
