import fs from 'node:fs';

// This device's connection to the sync service, in a small file beside the database. Not in it, so
// a copied database doesn't start syncing by itself (docs/sync-plan.md, Keys).

export type Link = {
  address: string;
  deviceId: string;
  deviceName: string;
  key: string;
  serverId: string;
  // When this device and the server last had the same data. Only kept up to date when the server
  // stops answering and when the app closes: a line in Settings isn't worth a write every 10 seconds.
  syncedAt: string | null;
};

export type LinkStore = {
  load(): Promise<Link | null>;
  save(link: Link): Promise<void>;
  clear(): void;
};

// Electron's safeStorage: Windows encrypts for this Windows account, so the file is no use to
// another one, or on another computer.
type Vault = {
  encryptStringAsync(text: string): Promise<Buffer>;
  // It also says when Windows has a newer key to encrypt with. Nothing to do: the file is saved
  // again every time the app closes.
  decryptStringAsync(encrypted: Buffer): Promise<{ result: string }>;
};

export function linkFile(file: string, vault: Vault): LinkStore {
  return {
    async load() {
      if (!fs.existsSync(file)) return null;
      try {
        const saved = JSON.parse(fs.readFileSync(file, 'utf8')) as Link;
        const { result } = await vault.decryptStringAsync(Buffer.from(saved.key, 'base64'));
        return { ...saved, key: result };
      } catch (error) {
        // Damaged, or from another computer. The device can be paired again.
        console.error('Reading the sync connection failed:', error);
        return null;
      }
    },
    async save(link) {
      const key = (await vault.encryptStringAsync(link.key)).toString('base64');
      // Written beside it and then put in its place, so a crash can't leave half a file.
      fs.writeFileSync(`${file}.new`, JSON.stringify({ ...link, key }, null, 2));
      fs.renameSync(`${file}.new`, file);
    },
    clear() {
      fs.rmSync(file, { force: true });
    },
  };
}
