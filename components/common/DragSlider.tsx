import React, { useRef } from 'react';
import { View, StyleSheet, PanResponder, LayoutChangeEvent } from 'react-native';
import { colors } from '@/constants/theme';
import { diagLog } from '@/services/diagnostics';

interface DragSliderProps {
  value: number;
  min?: number;
  max?: number;
  color?: string;
  onChange: (v: number) => void;
  onCommit?: (v: number) => void;
}

// Ползунок с честной калибровкой: viewX берём через measureInWindow и
// обновляем в grant/onLayout — locationX на Android бывает неверным,
// из-за чего ползунок прыгал в случайное место и дёргался.
export function DragSlider({ value, min = 0, max = 100, color = colors.accentPrimary, onChange, onCommit }: DragSliderProps) {
  const viewRef = useRef<View>(null);
  const viewXRef = useRef(0);
  const widthRef = useRef(0);
  const valueRef = useRef(value);
  valueRef.current = value;
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const onCommitRef = useRef(onCommit);
  onCommitRef.current = onCommit;

  const clamp = (v: number) => Math.max(min, Math.min(max, v));

  const calibrate = () => {
    viewRef.current?.measureInWindow((x, _y, w) => {
      if (typeof x === 'number' && Number.isFinite(x)) viewXRef.current = x;
      if (typeof w === 'number' && w > 0) widthRef.current = w;
    });
  };

  const updateFromPageX = (pageX: number) => {
    // Защита от NaN: на новой архитектуре pageX изредка приходит неопределённым,
    // а width в процентах «NaN%» роняет нативный рендер на Android (краш в release).
    if (typeof pageX !== 'number' || !Number.isFinite(pageX)) return;
    if (widthRef.current <= 0) return;
    const pct = Math.max(0, Math.min(1, (pageX - viewXRef.current) / widthRef.current));
    const val = Math.round(clamp(min + pct * (max - min)));
    if (!Number.isFinite(val)) return;
    onChangeRef.current(val);
  };

  const responder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      // Ползунок реагирует только на горизонтальное движение: вертикальный
      // свайп по карточке уходит в прокрутку и не сдвигает значение.
      onMoveShouldSetPanResponder: (_e, g) =>
        Math.abs(g.dx) > 8 && Math.abs(g.dx) > Math.abs(g.dy),
      onPanResponderGrant: (e) => {
        const pageX = e.nativeEvent.pageX as number;
        diagLog('ui', `slider:grant x:${Math.round(pageX)} w:${Math.round(widthRef.current)}`);
        // viewX берём только из measureInWindow/onLayout: locationX на Android
        // бывает неверным (урок про locationX) и давал прыжок при первом касании.
        calibrate();
        updateFromPageX(pageX);
      },
      onPanResponderMove: (e) => {
        updateFromPageX(e.nativeEvent.pageX);
      },
      onPanResponderRelease: () => {
        calibrate();
        onCommitRef.current?.(valueRef.current);
      },
      onPanResponderTerminate: () => {
        diagLog('ui', 'slider:TERMINATE system grabbed gesture');
        onCommitRef.current?.(valueRef.current);
      },
    })
  ).current;

  const rawPos = ((value - min) / (max - min)) * 100;
  const pos = Number.isFinite(rawPos) ? Math.max(0, Math.min(100, rawPos)) : 0;
  const centerAt50 = min < 0;

  return (
    <View
      ref={viewRef}
      style={styles.hit}
      {...responder.panHandlers}
      onLayout={(ev: LayoutChangeEvent) => {
        widthRef.current = ev.nativeEvent.layout.width;
        calibrate();
      }}
    >
      <View style={styles.track}>
        {centerAt50 ? <View style={styles.center} /> : null}
        {centerAt50 ? (
          <View
            style={[
              styles.fillCenter,
              {
                left: value < (min + max) / 2 ? `${pos}%` : '50%',
                width: `${Math.abs(pos - 50)}%`,
                backgroundColor: color,
              },
            ]}
          />
        ) : (
          <View style={[styles.fillLinear, { width: `${pos}%`, backgroundColor: color }]} />
        )}
        <View style={[styles.thumb, { left: `${pos}%`, borderColor: color, shadowColor: color }]} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  hit: { paddingVertical: 10 },
  track: {
    height: 4,
    backgroundColor: colors.surfaceElevated,
    borderRadius: 2,
    position: 'relative',
  },
  center: {
    position: 'absolute',
    left: '50%',
    top: -2,
    bottom: -2,
    width: 1,
    backgroundColor: 'rgba(255,255,255,0.3)',
  },
  fillLinear: { height: '100%', borderRadius: 2 },
  fillCenter: { position: 'absolute', top: 0, bottom: 0, borderRadius: 2 },
  thumb: {
    position: 'absolute',
    width: 18,
    height: 18,
    borderRadius: 9,
    top: -7,
    marginLeft: -9,
    backgroundColor: '#FFF',
    borderWidth: 2,
    shadowOpacity: 0.4,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
  },
});
