import OS from 'os';
import Path from 'path';
import { spawn } from 'child_process';
import parseArgs from 'minimist';
import {
    BrowserWindow,
    app as application,
    dialog,
    session,
    shell,
} from 'electron';
import log from 'electron-log/main';
import { updateElectronApp } from 'update-electron-app';
import {
    installChromeWebStore,
    installExtension,
    updateExtensions,
} from 'electron-chrome-web-store';

const UPDATE_CONFIG_TEMPLATE_URL =
    'https://r.tanki.space/tanki-tweaks-client/update-config-template.json';

const TANKI_ONLINE_URL = 'https://tankionline.com/play/';

const EXTERNAL_BROWSER_URLS = [
    'https://tanki.space',
    'https://tanki.space/tweaks',
    'https://discord.gg/hJn2QeJsT3',
    'https://t.me/tanki_projects',
    'https://ru.tankiforum.com/topic/320910/',
    'https://boosty.to/tanki-projects',
] as const;

const EXTENSION_IDS = ['khcoecipddmigggaeokhmhmhjhlpcpnb'] as const;

const GPU_SWITCHES = [
    'disable-renderer-backgrounding',
    'force_high_performance_gpu',
    'ignore-gpu-blocklist',
    'enable-gpu-rasterization',
] as const;

const options = parseArgs(process.argv.slice(1));

const main = async (): Promise<void> => {
    Object.assign(console, log.functions);

    if (require('electron-squirrel-startup')) {
        application.quit();

        return;
    }

    if (OS.platform() === 'win32' && process.env.GPU_SET !== 'true') {
        spawn(process.execPath, process.argv.slice(1), {
            detached: true,
            stdio: 'ignore',
            env: {
                ...process.env,
                SHIM_MCCOMPAT: '0x800000001',
                GPU_SET: 'true',
            },
        }).unref();

        application.quit();

        return;
    }

    if (OS.platform() === 'win32') {
        try {
            const response = await fetch(UPDATE_CONFIG_TEMPLATE_URL, {
                signal: AbortSignal.timeout(5000),
            });

            const updateConfigTemplate = await response.text();

            const updateConfig = JSON.parse(
                updateConfigTemplate
                    .replaceAll('[platform]', OS.platform())
                    .replaceAll('[arch]', OS.arch())
                    .replaceAll('[version]', application.getVersion()),
            );

            updateElectronApp({ logger: log, ...updateConfig });
        } catch (error) {
            log.error(error);
        }
    }

    for (const flag of GPU_SWITCHES) {
        application.commandLine.appendSwitch(flag);
    }

    await application.whenReady();

    if (!(await canConnect(options.url ?? TANKI_ONLINE_URL))) {
        dialog.showErrorBox(
            'Error / Ошибка',
            'Unable to connect to the game server.\n\n' +
                'Нет подключения к серверу игры.',
        );

        application.quit();

        return;
    }

    await loadExtensions();

    await createMainWindow();
}

const canConnect = async (url: string, tries: number = 3): Promise<boolean> => {
    for (let i = 0; i < tries; i++) {
        try {
            const { ok } = await fetch(url, {
                method: 'HEAD',
                signal: AbortSignal.timeout(5_000),
                redirect: 'follow',
            });

            if (ok) {
                return true;
            }
        } catch (error) {}
    }

    return false;
};

const loadExtensions = async (): Promise<void> => {
    const extensionsPath = Path.join(
        application.getPath('userData'),
        'extensions',
    );

    try {
        await installChromeWebStore({
            session: session.defaultSession,
            extensionsPath,
            autoUpdate: true,
            loadExtensions: true,
            allowUnpackedExtensions: true,
        });

        const extensionResults = await Promise.allSettled(
            EXTENSION_IDS.map((extensionId) =>
                installExtension(extensionId, {
                    session: session.defaultSession,
                    extensionsPath,
                    loadExtensionOptions: { allowFileAccess: true },
                }),
            ),
        );

        extensionResults.forEach((result) => {
            if (result.status === 'rejected') {
                log.error(result.reason);
            }
        });

        await updateExtensions(session.defaultSession);
    } catch (error) {
        log.error(error);
    }
};

const createMainWindow = async (): Promise<BrowserWindow> => {
    const window = new BrowserWindow({
        width: 1280,
        height: 800,
        title: 'Tanki Online',
        titleBarStyle:
            OS.platform() === 'darwin' ? 'customButtonsOnHover' : 'default',
        show: false,
    });

    if (OS.platform() === 'win32') {
        window.setIcon(
            Path.join(application.getAppPath(), 'resources/icons/icon.ico'),
        );
    } else if (OS.platform() === 'linux') {
        window.setIcon(
            Path.join(application.getAppPath(), 'resources/icons/icon.png'),
        );
    }

    window.setMenuBarVisibility(false);

    window.webContents.setWindowOpenHandler(({ url }) => {
        if (
            EXTERNAL_BROWSER_URLS.some((externalUrl) =>
                url.startsWith(externalUrl),
            )
        ) {
            shell.openExternal(url);

            return {
                action: 'deny',
            };
        }
        return {
            action: 'allow',
        };
    });

    window.once('ready-to-show', () => {
        window.maximize();
        window.focus();
    });

    await window.loadURL(options.url ?? TANKI_ONLINE_URL);

    return window;
};

main().catch(log.error);
