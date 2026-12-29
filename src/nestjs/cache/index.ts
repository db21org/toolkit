import { TransientCache } from "@db21/toolkit/cache";
import {
  createRedisCache,
  type RedisCacheOptions,
} from "@db21/toolkit/cache/redis";
import {
  type DynamicModule,
  type FactoryProvider,
  Module,
  type ModuleMetadata,
} from "@nestjs/common";

export type CacheModuleAsyncOptions<DependenciesT extends unknown[]> = {
  imports?: ModuleMetadata["imports"];
  inject?: FactoryProvider["inject"];
  useFactory: (
    ...dependencies: DependenciesT
  ) => RedisCacheOptions | Promise<RedisCacheOptions>;
};

const optionsToken = Symbol("toolkit-cache-options");

class CacheShutdown {
  public constructor(private readonly cache: TransientCache) {}

  public async onApplicationShutdown(): Promise<void> {
    await this.cache.close();
  }
}

/** Import once in an application-owned module and re-export for feature modules. */
@Module({})
export class CacheModule {
  /**
   * @param options Explicit Redis and cache policy settings.
   * @returns Non-global Nest module exporting TransientCache.
   */
  public static register(options: RedisCacheOptions): DynamicModule {
    return this.registerAsync({ useFactory: () => options });
  }

  /**
   * @param options Application-owned imports, injection tokens and options factory.
   * @returns Non-global Nest module exporting TransientCache.
   */
  public static registerAsync<DependenciesT extends unknown[]>(
    options: CacheModuleAsyncOptions<DependenciesT>,
  ): DynamicModule {
    return {
      module: CacheModule,
      imports: options.imports ?? [],
      providers: [
        {
          provide: optionsToken,
          inject: options.inject ?? [],
          useFactory: options.useFactory,
        },
        {
          provide: TransientCache,
          inject: [optionsToken],
          useFactory: (settings: RedisCacheOptions): TransientCache =>
            createRedisCache(settings),
        },
        {
          provide: CacheShutdown,
          inject: [TransientCache],
          useFactory: (cache: TransientCache): CacheShutdown =>
            new CacheShutdown(cache),
        },
      ],
      exports: [TransientCache],
    };
  }
}

export { TransientCache } from "@db21/toolkit/cache";
export type { RedisCacheOptions } from "@db21/toolkit/cache/redis";
