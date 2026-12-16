// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import React from 'react';
import { render, waitFor, cleanup } from '@testing-library/react';
import type { SDMXDimension, SDMXMapConfig, VisualRenderStatus } from '../types';

const MARKUP = '<img src=x onerror=alert(1)>';

// Parser stand-in for a provider whose labels carry markup: the indicator
// value, the unit and a dimension name
vi.mock('sdmx-json-parser', () => {
    const markup = '<img src=x onerror=alert(1)>';
    class SDMXParser {
        async getDatasets() {}
        getData() {
            return [{ FREQ: 'Annual', GEO_PICT: 'Fiji', INDICATOR: markup, value: 12 }];
        }
        getDimensions() {
            return [
                { id: 'FREQ', name: 'Frequency', keyPosition: 0, values: [{ id: 'A', name: 'Annual' }] },
                { id: 'GEO_PICT', name: markup, keyPosition: 1, values: [{ id: 'FJ', name: 'Fiji' }] },
                { id: 'INDICATOR', name: 'Indicator', keyPosition: 2, values: [{ id: 'X', name: markup }] }
            ];
        }
        getAttributes() {
            return [{ id: 'UNIT_MEASURE', name: 'Unit', values: [{ id: 'U', name: markup }] }];
        }
    }
    return { SDMXParser };
});

import MapComponent from './index';
import { mapTooltipRows, writeMapLegend, writeMapTooltip } from './mapText';

afterEach(() => {
    cleanup();
});

const renderMap = async (title: string) => {
    const statuses: VisualRenderStatus[] = [];
    const config: SDMXMapConfig = {
        id: 'map-text',
        type: 'map',
        xAxisConcept: 'GEO_PICT',
        colorScheme: 'Blues',
        legend: { concept: 'INDICATOR' },
        title: { text: title },
        data: 'https://example.org/rest/data/X,Y,1.0/all, {GEO_PICT} | https://example.org/eez.json, EPSG:4326, {id}'
    };
    const view = render(<MapComponent config={config} language="en" onVisualRender={(s) => statuses.push(s)} />);
    await waitFor(() => {
        expect(statuses.map((s) => s.status)).toEqual(['loading', 'rendered']);
    });
    return view;
};

describe('map title and legend', () => {
    it('writes a title whose placeholder completes a tag as literal text', async () => {
        const { container } = await renderMap('<{FREQ} onmouseover=alert(1)>x');

        const legend = container.ownerDocument.querySelector('.ol-control-panel')!;
        expect(legend.children[0].textContent).toBe('<A onmouseover=alert(1)>x');
        expect(container.ownerDocument.querySelector('[onmouseover]')).toBeNull();
    });

    it('writes the indicator name from the data as text in the legend', async () => {
        const { container } = await renderMap('Map');

        const legendItem = container.ownerDocument.querySelector('.ol-control-panel')!.children[1];
        await waitFor(() => {
            expect(legendItem.textContent).toContain(MARKUP);
        });
        // the colour scheme preview is the only image
        const images = legendItem.querySelectorAll('img');
        expect(images).toHaveLength(1);
        expect(images[0].getAttribute('onerror')).toBeNull();
        expect(container.ownerDocument.querySelector('img[src="x"]')).toBeNull();
    });
});

describe('writeMapLegend', () => {
    it('shows the range around the preview, then the indicator name', () => {
        const element = document.createElement('div');
        writeMapLegend(element, { min: 1.5, max: 9.2 }, 'data:image/png;base64,AA', 'Population');

        expect(element.textContent).toBe('1  10 Population');
        expect(element.querySelector('img')!.getAttribute('src')).toBe('data:image/png;base64,AA');
    });

    it('clears the legend when no value is numeric', () => {
        const element = document.createElement('div');
        element.textContent = 'stale';
        writeMapLegend(element, null, 'data:image/png;base64,AA', 'Population');

        expect(element.childNodes).toHaveLength(0);
    });
});

describe('map tooltip', () => {
    const dimensions: SDMXDimension[] = [
        { id: 'GEO_PICT', name: MARKUP, keyPosition: 0, values: [] },
        { id: 'SEX', name: 'Sex', keyPosition: 1, values: [] },
        { id: 'AGE', name: 'Age', keyPosition: 2, values: [] }
    ];

    it('lists the dimensions the observation carries a value for', () => {
        expect(mapTooltipRows(dimensions, { GEO_PICT: 'Fiji', SEX: '', AGE: MARKUP })).toEqual([
            { name: MARKUP, value: 'Fiji' },
            { name: 'Age', value: MARKUP }
        ]);
        expect(mapTooltipRows(dimensions, null)).toEqual([]);
    });

    it('writes the value line, dimension names and values as text', () => {
        const header = document.createElement('div');
        const content = document.createElement('div');
        writeMapTooltip(header, content, `12 ${MARKUP}`, mapTooltipRows(dimensions, { GEO_PICT: 'Fiji', AGE: MARKUP }), 'tooltip-table');

        expect(header.textContent).toBe(`12 ${MARKUP}`);
        expect(header.children).toHaveLength(0);
        const table = content.querySelector('table.tooltip-table')!;
        const cells = Array.from(table.querySelectorAll('td')).map((cell) => cell.textContent);
        expect(cells).toEqual([MARKUP, 'Fiji', 'Age', MARKUP]);
        expect(content.querySelector('img')).toBeNull();
    });
});
