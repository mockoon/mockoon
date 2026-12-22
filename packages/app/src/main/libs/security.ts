import type { BrowserWindow, IpcMainEvent, IpcMainInvokeEvent } from 'electron';
import { promises as fsPromises } from 'fs';
import {
  format as pathFormat,
  parse as pathParse,
  resolve as pathResolve
} from 'path';
import { isLoopbackHostname } from 'src/shared/libs/url';

/**
 * Harmless text/data extensions safe to open directly via shell.openPath.
 * Any other file type falls back to shell.showItemInFolder.
 */
const ALLOWED_OPEN_FILE_EXTENSIONS = new Set([
  '.json',
  '.xml',
  '.yaml',
  '.yml',
  '.txt',
  '.csv',
  '.md',
  '.log'
]);

/**
 * Verify that an IPC event originated from the main window's local renderer frame
 */
export const isValidIPCSender = (
  event: Pick<IpcMainEvent | IpcMainInvokeEvent, 'sender' | 'senderFrame'>,
  mainWindow: Pick<BrowserWindow, 'isDestroyed' | 'webContents'> | undefined
): boolean => {
  if (!mainWindow || mainWindow.isDestroyed()) {
    return false;
  }

  if (event.sender !== mainWindow.webContents) {
    return false;
  }

  if (
    !event.senderFrame ||
    event.senderFrame !== mainWindow.webContents.mainFrame
  ) {
    return false;
  }

  return event.senderFrame.url.startsWith('file://');
};

/**
 * Detect UNC/network share paths, Windows device namespaces, URI schemes, or null bytes
 */
export const isNetworkOrUriPath = (filePath: unknown): boolean => {
  if (typeof filePath !== 'string' || filePath.length === 0) {
    return true;
  }

  if (filePath.includes('\0')) {
    return true;
  }

  const trimmed = filePath.trim();

  if (
    trimmed.startsWith('\\\\') ||
    trimmed.startsWith('//') ||
    /^[a-zA-Z][a-zA-Z0-9+.-]+:/.test(trimmed)
  ) {
    return true;
  }

  return false;
};

/**
 * Check if a file path uses an allowlisted harmless text/data extension
 */
export const isAllowedOpenFileExtension = (filePath: string): boolean => {
  // Strip trailing dots/spaces because Windows ignores them when resolving extensions
  const normalizedName = pathParse(filePath).base.replace(/[. ]+$/, '');
  const lastDotIndex = normalizedName.lastIndexOf('.');

  if (lastDotIndex <= 0) {
    return false;
  }

  return ALLOWED_OPEN_FILE_EXTENSIONS.has(
    normalizedName.slice(lastDotIndex).toLowerCase()
  );
};

/**
 * Validate and canonicalize a local file path for APP_OPEN_FILE.
 * Returns whether it is safe to open directly via shell.openPath
 * (false means reveal in folder via shell.showItemInFolder instead).
 */
export const resolveOpenFileTarget = async (
  resolvedPath: string
): Promise<{ path: string; allowDirectOpen: boolean }> => {
  if (isNetworkOrUriPath(resolvedPath)) {
    throw new Error('Rejected network or URI path in APP_OPEN_FILE');
  }

  const realPath = await fsPromises.realpath(resolvedPath);

  if (isNetworkOrUriPath(realPath)) {
    throw new Error('Rejected resolved network path in APP_OPEN_FILE');
  }

  const stats = await fsPromises.stat(realPath);

  if (!stats.isFile()) {
    throw new Error(`Rejected non-regular file in APP_OPEN_FILE: ${realPath}`);
  }

  return {
    path: realPath,
    allowDirectOpen:
      isAllowedOpenFileExtension(resolvedPath) &&
      isAllowedOpenFileExtension(realPath)
  };
};

/**
 * Parse and validate an external URL before passing it to shell.openExternal
 */
export const parseAllowedExternalUrl = (
  rawUrl: unknown,
  options?: { requireHttpsExceptLoopback?: boolean }
): URL | null => {
  if (typeof rawUrl !== 'string' || rawUrl.trim().length === 0) {
    return null;
  }

  try {
    const parsedUrl = new URL(rawUrl);

    if (parsedUrl.protocol !== 'https:' && parsedUrl.protocol !== 'http:') {
      return null;
    }

    if (
      options?.requireHttpsExceptLoopback &&
      parsedUrl.protocol === 'http:' &&
      !isLoopbackHostname(parsedUrl.hostname)
    ) {
      return null;
    }

    return parsedUrl;
  } catch {
    return null;
  }
};

/**
 * Track file paths explicitly selected by the user through native OS file dialogs
 */
export const createFileDialogApprovalStore = () => {
  const approvedReadPaths = new Set<string>();
  const approvedWritePaths = new Set<string>();

  return {
    approveReadPath: (filePath: string) => {
      if (!isNetworkOrUriPath(filePath)) {
        approvedReadPaths.add(pathResolve(filePath));
      }
    },
    approveWritePath: (filePath: string, replaceWithJsonExtension = false) => {
      if (isNetworkOrUriPath(filePath)) {
        return;
      }

      approvedWritePaths.add(pathResolve(filePath));

      if (replaceWithJsonExtension) {
        approvedWritePaths.add(
          pathResolve(
            pathFormat({ ...pathParse(filePath), base: '', ext: '.json' })
          )
        );
      }
    },
    isReadPathApproved: (filePath: unknown): filePath is string =>
      typeof filePath === 'string' &&
      !isNetworkOrUriPath(filePath) &&
      approvedReadPaths.has(pathResolve(filePath)),
    isWritePathApproved: (filePath: unknown): filePath is string =>
      typeof filePath === 'string' &&
      !isNetworkOrUriPath(filePath) &&
      approvedWritePaths.has(pathResolve(filePath)),
    clear: () => {
      approvedReadPaths.clear();
      approvedWritePaths.clear();
    }
  };
};
