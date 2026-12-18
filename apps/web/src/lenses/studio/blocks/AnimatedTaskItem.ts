import TaskItem from '@tiptap/extension-task-item';

const SVG_NS = 'http://www.w3.org/2000/svg';

/**
 * TaskItem extension with an inline SVG checkmark (`pathLength="1"`)
 * so checking/unchecking animates a smooth hand-drawn stroke.
 */
export const AnimatedTaskItem = TaskItem.extend({
  addNodeView() {
    return ({ node, HTMLAttributes, getPos, editor }) => {
      let currentNode = node;

      const listItem = document.createElement('li');
      for (const [key, val] of Object.entries(HTMLAttributes)) {
        if (val !== undefined && val !== null) {
          listItem.setAttribute(key, String(val));
        }
      }
      listItem.dataset.type = 'taskItem';
      listItem.dataset.checked = String(Boolean(node.attrs.checked));

      const label = document.createElement('label');
      label.contentEditable = 'false';

      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.checked = Boolean(node.attrs.checked);

      const box = document.createElement('span');
      box.className = 'aether-task-checkbox';
      box.setAttribute('aria-hidden', 'true');

      const svg = document.createElementNS(SVG_NS, 'svg');
      svg.setAttribute('viewBox', '0 0 18 18');
      svg.setAttribute('fill', 'none');

      const checkD = 'M3.4 9.2L7 13L18.8 0.4';

      const halo = document.createElementNS(SVG_NS, 'path');
      halo.setAttribute('class', 'aether-check-halo');
      halo.setAttribute('d', checkD);
      halo.setAttribute('pathLength', '1');
      halo.setAttribute('stroke-linecap', 'round');
      halo.setAttribute('stroke-linejoin', 'round');

      const path = document.createElementNS(SVG_NS, 'path');
      path.setAttribute('class', 'aether-check-stroke');
      path.setAttribute('d', checkD);
      path.setAttribute('pathLength', '1');
      path.setAttribute('stroke-linecap', 'round');
      path.setAttribute('stroke-linejoin', 'round');

      svg.appendChild(halo);
      svg.appendChild(path);
      box.appendChild(svg);
      label.appendChild(checkbox);
      label.appendChild(box);

      const content = document.createElement('div');
      content.className = 'aether-task-content';

      listItem.appendChild(label);
      listItem.appendChild(content);

      checkbox.addEventListener('change', () => {
        if (!editor.isEditable) {
          checkbox.checked = Boolean(currentNode.attrs.checked);
          return;
        }
        const checked = checkbox.checked;
        const pos = typeof getPos === 'function' ? getPos() : undefined;
        if (typeof pos !== 'number') return;

        editor
          .chain()
          .focus(undefined, { scrollIntoView: false })
          .command(({ tr }) => {
            tr.setNodeMarkup(pos, undefined, {
              ...currentNode.attrs,
              checked,
            });
            return true;
          })
          .run();
      });

      return {
        dom: listItem,
        contentDOM: content,
        update: (updatedNode) => {
          if (updatedNode.type !== currentNode.type) {
            return false;
          }
          currentNode = updatedNode;
          const isChecked = Boolean(updatedNode.attrs.checked);
          listItem.dataset.checked = String(isChecked);
          checkbox.checked = isChecked;
          return true;
        },
      };
    };
  },
});
