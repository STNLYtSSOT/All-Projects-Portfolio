import './App.css';
import { useState, useEffect } from 'react';
import axios from 'axios';

// Base URL for FastAPI Backend
const API_BASE_URL = 'http://localhost:8000';

export default function App() {
  // State Management
  const [products, setProducts] = useState([
    // Initial sample data based on image
    { id: 1, name: 'Phone', description: 'A smartphone', price: 699.99, quantity: 50 },
    { id: 2, name: 'Laptop', description: 'A powerful laptop', price: 999.99, quantity: 30 },
    { id: 3, name: 'Pen', description: 'A blue ink pen', price: 1.99, quantity: 100 },
    { id: 4, name: 'Table', description: 'A wooden table', price: 199.99, quantity: 20 },
  ]);

  const [searchQuery, setSearchQuery] = useState('');
  const [isEditing, setIsEditing] = useState(false);
  const [formData, setFormData] = useState({
    id: '',
    name: '',
    description: '',
    price: '',
    quantity: '',
  });

  // -------------------------------------------------------------
  // API Integration Functions (FastAPI Endpoints)
  // -------------------------------------------------------------

  // GET: Fetch products from FastAPI backend
  const fetchProducts = async () => {
    try {
      const response = await axios.get(`${API_BASE_URL}/products/`);
      setProducts(response.data);
    } catch (error) {
      console.error('Error fetching products from FastAPI:', error);
    }
  };

  useEffect(() => {
    // Uncomment below to load live data on component mount
    // fetchProducts();
  }, []);

  // Handle Form Inputs
  const handleInputChange = (e) => {
    const { name, value } = e.target;
    setFormData({ ...formData, [name]: value });
  };

  // POST / PUT: Create or Update Product
  const handleSubmit = async (e) => {
    e.preventDefault();
    const payload = {
      id: Number(formData.id),
      name: formData.name,
      description: formData.description,
      price: parseFloat(formData.price),
      quantity: Number(formData.quantity),
    };

    if (isEditing) {
      // UPDATE Endpoint: PUT /products/{id}
      try {
        await axios.put(`${API_BASE_URL}/products/${payload.id}`, payload);
        setProducts(products.map((p) => (p.id === payload.id ? payload : p)));
      } catch (error) {
        console.error('Error updating product:', error);
      }
    } else {
      // CREATE Endpoint: POST /products/
      try {
        await axios.post(`${API_BASE_URL}/products/`, payload);
        setProducts([...products, payload]);
      } catch (error) {
        console.error('Error adding product:', error);
      }
    }

    // Reset Form
    setFormData({ id: '', name: '', description: '', price: '', quantity: '' });
    setIsEditing(false);
  };

  // Populate Form for Editing
  const handleEdit = (product) => {
    setFormData(product);
    setIsEditing(true);
  };

  // DELETE: Delete Product
  const handleDelete = async (id) => {
    try {
      await axios.delete(`${API_BASE_URL}/products/${id}`);
      setProducts(products.filter((product) => product.id !== id));
    } catch (error) {
      console.error('Error deleting product:', error);
    }
  };

  // Filter products by search term
  const filteredProducts = products.filter((product) => {
    const query = searchQuery.toLowerCase();
    return (
      product.id.toString().includes(query) ||
      product.name.toLowerCase().includes(query) ||
      product.description.toLowerCase().includes(query)
    );
  });

  return (
    <div className="min-h-screen bg-linear-to-br from-purple-700 via-purple-600 to-indigo-800 text-gray-800 p-6 font-sans">
      <div className="max-w-6xl mx-auto space-y-6">
        
        {/* Top Header Bar */}
        <header className="flex justify-between items-center py-2">
          <div className="flex items-center space-x-3">
            <span className="text-2xl">📦</span>
            <h1 className="text-2xl font-bold text-white tracking-wide">Telusko Trac</h1>
          </div>
          <button
            onClick={fetchProducts}
            className="px-4 py-1.5 bg-white/20 hover:bg-white/30 text-white rounded-lg text-sm transition-all shadow-sm"
          >
            Refresh
          </button>
        </header>

        {/* Top Stats & Search Bar Area */}
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
          <div className="bg-slate-200 text-slate-800 text-xs font-bold px-4 py-1.5 rounded-full shadow">
            Total: {filteredProducts.length}
          </div>
          <div className="w-full md:w-80">
            <input
              type="text"
              placeholder="Search by id, name or description..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full px-4 py-2 text-sm rounded-lg border border-gray-200 focus:outline-none focus:ring-2 focus:ring-purple-400 bg-white shadow-sm"
            />
          </div>
        </div>

        {/* Form and Marketing Panel */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          
          {/* Add / Edit Product Form Panel */}
          <div className="lg:col-span-2 bg-white rounded-2xl p-6 shadow-xl">
            <h2 className="text-lg font-bold text-gray-800 mb-4">
              {isEditing ? 'Edit Product' : 'Add Product'}
            </h2>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <input
                  type="number"
                  name="id"
                  placeholder="ID"
                  value={formData.id}
                  onChange={handleInputChange}
                  disabled={isEditing}
                  required
                  className="px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:border-purple-500 disabled:bg-gray-100"
                />
                <input
                  type="text"
                  name="name"
                  placeholder="Name"
                  value={formData.name}
                  onChange={handleInputChange}
                  required
                  className="px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:border-purple-500"
                />
                <input
                  type="text"
                  name="description"
                  placeholder="Description"
                  value={formData.description}
                  onChange={handleInputChange}
                  required
                  className="px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:border-purple-500"
                />
                <input
                  type="number"
                  step="0.01"
                  name="price"
                  placeholder="Price"
                  value={formData.price}
                  onChange={handleInputChange}
                  required
                  className="px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:border-purple-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-center">
                <input
                  type="number"
                  name="quantity"
                  placeholder="Quantity"
                  value={formData.quantity}
                  onChange={handleInputChange}
                  required
                  className="px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:border-purple-500"
                />
              </div>

              <div>
                <button
                  type="submit"
                  className="px-6 py-2 bg-purple-700 hover:bg-purple-800 text-white font-medium text-sm rounded-lg shadow-md transition-colors"
                >
                  {isEditing ? 'Update' : 'Add'}
                </button>
              </div>
            </form>
          </div>

          {/* Info Card */}
          <div className="bg-white rounded-2xl p-6 shadow-xl flex flex-col justify-between">
            <div className="space-y-2">
              <div className="flex items-center space-x-2">
                <span className="w-3 h-3 bg-purple-600 rounded-sm"></span>
                <h3 className="text-xl font-bold text-purple-900">Track. Manage. Grow.</h3>
              </div>
              <p className="text-sm text-gray-500 italic leading-relaxed pt-2">
                Streamline your inventory with smart product management that scales with your business.
              </p>
            </div>
            <div className="mt-6 flex items-center justify-center space-x-1 text-xs tracking-wider text-gray-400 font-semibold">
              <span>POWERED BY</span>
              <span className="text-amber-500 font-bold bg-amber-50 px-2 py-0.5 rounded">TELUSKO</span>
            </div>
          </div>
        </div>

        {/* Products Table Card */}
        <div className="bg-white rounded-2xl p-6 shadow-xl overflow-x-auto">
          <h2 className="text-lg font-bold text-gray-800 mb-4">Products</h2>
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-gray-100 text-gray-500 font-semibold uppercase text-xs">
                <th className="pb-3 px-2">
                  ID <span className="inline-block text-purple-600">↑</span>
                </th>
                <th className="pb-3 px-2">NAME</th>
                <th className="pb-3 px-2">DESCRIPTION</th>
                <th className="pb-3 px-2">PRICE</th>
                <th className="pb-3 px-2">QUANTITY</th>
                <th className="pb-3 px-2">ACTIONS</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {filteredProducts.map((product) => (
                <tr key={product.id} className="hover:bg-gray-50/50">
                  <td className="py-4 px-2 font-medium text-gray-700">{product.id}</td>
                  <td className="py-4 px-2 font-bold text-gray-900">{product.name}</td>
                  <td className="py-4 px-2 text-gray-500">{product.description}</td>
                  <td className="py-4 px-2 font-bold text-purple-700">${Number(product.price).toFixed(2)}</td>
                  <td className="py-4 px-2">
                    <span className="px-3 py-1 bg-purple-100 text-purple-700 rounded-full text-xs font-semibold">
                      {product.quantity}
                    </span>
                  </td>
                  <td className="py-4 px-2">
                    <div className="flex items-center space-x-2">
                      <button
                        onClick={() => handleEdit(product)}
                        className="px-3 py-1.5 bg-blue-500 hover:bg-blue-600 text-white rounded-md text-xs font-medium transition-colors"
                      >
                        Edit
                      </button>
                      <button
                        onClick={() => handleDelete(product.id)}
                        className="px-3 py-1.5 bg-rose-500 hover:bg-rose-600 text-white rounded-md text-xs font-medium transition-colors"
                      >
                        Delete
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {filteredProducts.length === 0 && (
                <tr>
                  <td colSpan="6" className="text-center py-6 text-gray-400">
                    No products found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

      </div>
    </div>
  );
}