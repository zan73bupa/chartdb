import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';
import type { NodeType } from './canvas';

const getDiagramRenderProgress = (nodes: NodeType[]) => {
    let total = 0;
    let completed = 0;

    for (const node of nodes) {
        if (
            node.hidden ||
            (node.type !== 'table' &&
                node.type !== 'area' &&
                node.type !== 'note')
        ) {
            continue;
        }
        total++;
        if (node.measured?.width != null && node.measured.height != null) {
            completed++;
        }
    }

    return { total, completed };
};

export const DiagramRenderProgress: React.FC<{
    nodes: NodeType[];
    waitingForNodes: boolean;
}> = ({ nodes, waitingForNodes }) => {
    const { t } = useTranslation();
    const { total, completed } = useMemo(
        () => getDiagramRenderProgress(nodes),
        [nodes]
    );
    const pending = waitingForNodes || (total > 0 && completed < total);
    const [showCompletion, setShowCompletion] = useState(false);

    useEffect(() => {
        if (pending) {
            setShowCompletion(true);
            return;
        }
        if (showCompletion) {
            const timeout = setTimeout(() => setShowCompletion(false), 350);
            return () => clearTimeout(timeout);
        }
    }, [pending, showCompletion]);

    if (!pending && (!showCompletion || total === 0)) return null;

    const percentage =
        waitingForNodes || total === 0
            ? undefined
            : Math.floor((completed / total) * 100);

    return (
        <div className="pointer-events-none absolute left-1/2 top-3 z-30 w-52 -translate-x-1/2 rounded-md border bg-background/95 px-3 py-2 shadow-md">
            <div className="mb-1 flex justify-between gap-2 text-xs font-medium">
                <span>{t('loading_diagram')}</span>
                {percentage !== undefined ? <span>{percentage}%</span> : null}
            </div>
            <div
                role="progressbar"
                aria-label={t('loading_diagram')}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={percentage}
                className="h-1.5 overflow-hidden rounded-full bg-muted"
            >
                <div
                    className={cn(
                        'h-full bg-primary transition-[width]',
                        percentage === undefined &&
                            'w-1/3 animate-pulse motion-reduce:animate-none'
                    )}
                    style={
                        percentage === undefined
                            ? undefined
                            : { width: `${percentage}%` }
                    }
                />
            </div>
        </div>
    );
};
