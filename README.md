# NoLovePDF

![AI-Assisted](https://img.shields.io/badge/Code-AI--Assisted-1B7A7A?style=flat-square)

No love, no ads, no uploads. Just a local PDF workbench.

NoLovePDF runs entirely in your browser. Files, editing, previews, and exports stay on your device and are never uploaded.

> **Note:** Implementation was heavily AI-assisted (prompt-driven). Human involvement focused on:
> - **UI/UX Design:** Defining interaction workflows and control behaviors
> - **Iteration & QA:** Prompt engineering and end-to-end testing

## Getting started

Requires Node.js 20.19+ or 22.12+.

```bash
npm install
npm run dev
```

Open the local address shown in the terminal. Run `npm run build` to type-check and create a production build.

The interface defaults to English. Use **EN / 中文** in the top-right corner to switch languages.

## GitHub Pages

In the repository's **Settings → Pages**, set the build and deployment source to **GitHub Actions**. Push to the default branch to build and deploy the site, or run the **Deploy to GitHub Pages** workflow manually from the Actions tab. The Pages URL appears in the deployment and repository settings.

## Using the workbench

- Select or drop multiple PDF, JPG, PNG, DOCX, XLSX, or PPTX files to add their pages in file order. Images and Office files are converted to PDF locally.
- Office conversion is approximate: Word pagination and formatting can differ, Excel sheets are rendered as tables of cell values (without charts or formatting), and PowerPoint features such as animations, SmartArt, and some images may not appear. Converted Office pages are images, so their text is not selectable. Legacy DOC, XLS, and PPT files are not supported.
- Drag a page to another page's edge to reorder it, or to the center of another single page to combine them side by side or top to bottom. Combined pages can be split apart.
- Use the eye button for a preview. Zoom with the + and − controls, drag or use the arrow keys to move the page, and select the percentage to reset the view. Edit a page to rotate, zoom, and drag a crop area on the original. Each page in a combined layout can be edited separately.
- Vector export preserves page content but not interactive objects such as annotations, form controls, or links. Compressed export rasterizes the preview as JPEG, so text is no longer selectable. Compressed size estimates are sampled and may differ from the final size.
- PNG export renders each edited output page as an image. A single page downloads as a PNG; multiple pages download together in a ZIP archive. The quality slider controls PNG resolution (10–100% of twice the PDF page dimensions, subject to browser canvas limits) and compressed PDF quality; vector PDF export is unaffected. PNG images use a white background.

Files remain in the current page's memory; refreshing or closing the page clears the workbench. Encrypted or unsupported PDFs may not open or export; errors are displayed in the interface.
