// Keep the tactical map on Jolt's alternating diagonals.
// Vertex order is NW, NE, SE, SW. Keep winding upward, including in the reflected corners.
const odd=[[0,3,2],[0,2,1]], even=[[0,3,1],[1,3,2]];
export const triangles=(col,row)=>(col+row)&1 ? odd : even;

export function groundLevel(grid,point) {
    const {samples:n,spacing,centers,heights:h}=grid;
    for (const [cx,cy] of centers) {
        const u=(point.x-cx)/spacing+(n-1)/2, v=(point.y-cy)/spacing+(n-1)/2;
        if (u<0 || v<0 || u>=n-1 || v>=n-1) continue;
        const x=Math.floor(u), y=Math.floor(v), a=y*n+x, dx=u-x, dy=v-y;
        if ((x+y)&1) return dy>=dx ? (1-dy)*h[a]+(dy-dx)*h[a+n]+dx*h[a+n+1]
            : (1-dx)*h[a]+dy*h[a+n+1]+(dx-dy)*h[a+1];
        return dx+dy<=1 ? h[a]*(1-dx-dy)+h[a+1]*dx+h[a+n]*dy
            : h[a+1]*(1-dy)+h[a+n]*(1-dx)+h[a+n+1]*(dx+dy-1);
    }
    return 0;
}

export function groundGeometry(three,grid) {
    const {samples:n,spacing,heights}=grid;
    // The local Three bundle exposes BoxGeometry and its float position attribute.
    // Replace its buffers completely. There is only one surface, with no plane underneath.
    const geometry=new three.BoxGeometry(1,1,1);
    const Attribute=geometry.getAttribute('position').constructor;
    geometry.clearGroups();
    geometry.deleteAttribute('normal');
    geometry.deleteAttribute('uv');
    const positions=new Float32Array(3*n*n), colors=new Float32Array(3*n*n), indices=[];
    const mid=(n-1)*.5;
    for(let row=0;row<n;row++)for(let col=0;col<n;col++) {
        const i=row*n+col, z=heights[i];
        positions[3*i]=(col-mid)*spacing;
        positions[3*i+1]=z;
        positions[3*i+2]=(row-mid)*spacing;
        const shade=1+.09*z;
        colors[3*i]=.036*shade;
        colors[3*i+1]=.082*shade;
        colors[3*i+2]=.108*shade;
        if(row===n-1||col===n-1)continue;
        const vertices=[i,i+1,i+n+1,i+n];
        for (const [a,b,c] of triangles(col,row))indices.push(vertices[a],vertices[b],vertices[c]);
    }
    geometry.setAttribute('position',new Attribute(positions,3));
    geometry.setAttribute('color',new Attribute(colors,3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
    return geometry;
}
