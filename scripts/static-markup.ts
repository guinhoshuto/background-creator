import {createElement, type ComponentType, type ReactNode} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {Internals} from 'remotion';

type AnyProps = Record<string, unknown>;

export type StaticFrame = {
  component: ComponentType<AnyProps>; props: AnyProps; frame: number;
  width: number; height: number; fps: number; durationInFrames: number;
};

/**
 * One frame of a composition as static HTML, without a browser: the component inside the minimum Remotion context that
 * useCurrentFrame and useVideoConfig read (one composition, the timeline at `frame`). Effects do not run, so what a
 * component loads or paints in the browser (a canvas, the src of Remotion's <Img>) is missing from it.
 */
export const frameMarkup = ({component, props, frame, width, height, fps, durationInFrames}: StaticFrame) => {
  const id = 'static-markup';
  const composition = {
    id, component, defaultProps: {}, width, height, fps, durationInFrames, nonce: 0, folderName: null,
    parentFolderName: null, schema: null, calculateMetadata: null,
  };
  const metadata = {
    width, height, fps, durationInFrames, props, defaultCodec: null, defaultOutName: null,
    defaultVideoImageFormat: null, defaultPixelFormat: null, defaultProResProfile: null, defaultSampleRate: null,
  };
  const manager = {
    compositions: [composition], folders: [], currentCompositionMetadata: metadata, canvasContent: {type: 'composition', compositionId: id},
    currentAssetMetadata: null,
  };
  const timeline = {
    frame: {[id]: frame}, playing: false, rootId: '', playbackRate: 1, imperativePlaying: {current: false},
    setPlaybackRate: () => undefined, audioAndVideoTags: {current: []}, isInsideFreeze: false,
  };
  const internals = Internals as unknown as Record<string, {Provider: ComponentType<{value: unknown; children?: ReactNode}>}> & {
    CanUseRemotionHooksProvider: ComponentType<{children?: ReactNode}>;
  };
  return renderToStaticMarkup(
    createElement(internals.CompositionManager!.Provider, {value: manager},
      createElement(internals.TimelineContext!.Provider, {value: timeline},
        createElement(internals.CanUseRemotionHooksProvider, null, createElement(component, props)))),
  );
};
