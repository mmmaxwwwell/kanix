import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { KV, StorageError, STORAGE_KEYS } from '../../src/lib/editor/persistence';

/**
 * Minimal localStorage mock for Node/Vitest (jsdom provides one, but we
 * need to simulate quota errors).
 */
function createMockStorage() {
  let store: Record<string, string> = {};
  let disabled = false;
  let quotaLimit = Infinity;

  return {
    getItem(key: string): string | null {
      if (disabled) throw new DOMException('Storage disabled', 'SecurityError');
      return store[key] ?? null;
    },
    setItem(key: string, value: string): void {
      if (disabled) throw new DOMException('Storage disabled', 'SecurityError');
      const totalSize = Object.values(store).reduce((s, v) => s + v.length, 0) + value.length;
      if (totalSize > quotaLimit) {
        throw new DOMException('QuotaExceededError', 'QuotaExceededError');
      }
      store[key] = value;
    },
    removeItem(key: string): void {
      if (disabled) throw new DOMException('Storage disabled', 'SecurityError');
      delete store[key];
    },
    clear(): void {
      store = {};
    },
    get length(): number {
      return Object.keys(store).length;
    },
    key(index: number): string | null {
      return Object.keys(store)[index] ?? null;
    },
    // Test helpers
    _setDisabled(val: boolean) { disabled = val; },
    _setQuotaLimit(bytes: number) { quotaLimit = bytes; },
    _setRaw(key: string, value: string) { store[key] = value; },
  };
}

describe('KV<T> persistence wrapper', () => {
  let mockStorage: ReturnType<typeof createMockStorage>;

  beforeEach(() => {
    mockStorage = createMockStorage();
    // Replace global localStorage
    Object.defineProperty(globalThis, 'localStorage', {
      value: mockStorage,
      writable: true,
      configurable: true,
    });
  });

  afterEach(() => {
    mockStorage.clear();
  });

  describe('read()', () => {
    it('returns null when key does not exist', () => {
      const kv = new KV<string[]>('test.key');
      expect(kv.read()).toBeNull();
    });

    it('returns parsed value when key exists', () => {
      const data = [{ id: '1', name: 'Module A' }];
      mockStorage._setRaw('test.key', JSON.stringify(data));

      const kv = new KV<typeof data>('test.key');
      expect(kv.read()).toEqual(data);
    });

    it('returns null and logs warning on corrupted JSON', () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      mockStorage._setRaw('test.key', '{not valid json!!!');

      const kv = new KV<object>('test.key');
      const result = kv.read();

      expect(result).toBeNull();
      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining('Failed to read key "test.key"'),
        expect.anything(),
      );

      warnSpy.mockRestore();
    });

    it('returns null when localStorage is disabled', () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      mockStorage._setDisabled(true);

      const kv = new KV<string>('test.key');
      expect(kv.read()).toBeNull();
      expect(warnSpy).toHaveBeenCalled();

      warnSpy.mockRestore();
    });
  });

  describe('write()', () => {
    it('stores a JSON-serialized value', () => {
      const kv = new KV<number[]>('test.key');
      kv.write([1, 2, 3]);

      expect(mockStorage.getItem('test.key')).toBe('[1,2,3]');
    });

    it('throws StorageError when quota is exceeded', () => {
      mockStorage._setQuotaLimit(10); // very small quota

      const kv = new KV<string>('test.key');
      expect(() => kv.write('a'.repeat(100))).toThrow(StorageError);
    });

    it('throws StorageError when storage is disabled', () => {
      mockStorage._setDisabled(true);

      const kv = new KV<string>('test.key');
      expect(() => kv.write('hello')).toThrow(StorageError);
    });

    it('StorageError includes the original cause', () => {
      mockStorage._setDisabled(true);

      const kv = new KV<string>('test.key');
      try {
        kv.write('hello');
        expect.fail('should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(StorageError);
        expect((err as StorageError).cause).toBeDefined();
      }
    });
  });

  describe('safeMode', () => {
    it('write() is a no-op in safe mode', () => {
      const kv = new KV<string>('test.key', { safeMode: true });
      kv.write('should not persist');

      expect(mockStorage.getItem('test.key')).toBeNull();
    });

    it('remove() is a no-op in safe mode', () => {
      mockStorage._setRaw('test.key', '"existing"');

      const kv = new KV<string>('test.key', { safeMode: true });
      kv.remove();

      expect(mockStorage.getItem('test.key')).toBe('"existing"');
    });

    it('read() still works in safe mode', () => {
      mockStorage._setRaw('test.key', '"hello"');

      const kv = new KV<string>('test.key', { safeMode: true });
      expect(kv.read()).toBe('hello');
    });

    it('write() does not throw even when storage would fail', () => {
      mockStorage._setDisabled(true);

      const kv = new KV<string>('test.key', { safeMode: true });
      expect(() => kv.write('hello')).not.toThrow();
    });
  });

  describe('remove()', () => {
    it('removes an existing key', () => {
      mockStorage._setRaw('test.key', '"value"');

      const kv = new KV<string>('test.key');
      kv.remove();

      expect(mockStorage.getItem('test.key')).toBeNull();
    });
  });

  describe('exists()', () => {
    it('returns false for non-existent key', () => {
      const kv = new KV<string>('test.key');
      expect(kv.exists()).toBe(false);
    });

    it('returns true for existing key', () => {
      mockStorage._setRaw('test.key', '"val"');
      const kv = new KV<string>('test.key');
      expect(kv.exists()).toBe(true);
    });
  });

  describe('STORAGE_KEYS (IC-002)', () => {
    it('defines canonical key for modules', () => {
      expect(STORAGE_KEYS.modules).toBe('kanix.modules.v1');
    });

    it('defines canonical key for belts', () => {
      expect(STORAGE_KEYS.belts).toBe('kanix.belts.v1');
    });
  });
});
